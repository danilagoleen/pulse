import Foundation
import AVFoundation
import AudioToolbox
import Darwin
import CryptoKit

// CHECK's capture-only mode exits before any synth/output graph is constructed.
// The queue owns a bounded mono PCM buffer; no playback/monitoring connection.
final class CheckInputBuffer {
    let limit:Int
    let lock=NSLock()
    var data=Data()
    var error:OSStatus=noErr
    var timestampValid=true
    var discontinuities=0
    var firstHost:UInt64?; var lastHost:UInt64?
    var firstSample:Double?; var lastSample:Double?
    var lastOffset:Int=0; var previousFrames:Int=0
    init(_ limit:Int){self.limit=limit;data.reserveCapacity(limit)}
    func receive(_ queue:AudioQueueRef,_ buffer:AudioQueueBufferRef,_ stamp:AudioTimeStamp){
        lock.lock()
        let n=min(Int(buffer.pointee.mAudioDataByteSize),limit-data.count)
        let offset=data.count/4
        if n>0{
            // AudioQueue inStartTime identifies the FIRST sample in this buffer.
            // Host ticks are mach_absolute_time; do not replace missing flags with now().
            let hasBoth=(stamp.mFlags.rawValue & 3)==3 && stamp.mSampleTime.isFinite && stamp.mHostTime>0
            if !hasBoth||n%4 != 0{timestampValid=false}
            if hasBoth{
                if offset==0{firstHost=stamp.mHostTime;firstSample=stamp.mSampleTime}
                if let previous=lastSample,let host=lastHost {
                    if abs(stamp.mSampleTime-previous-Double(previousFrames))>0.5||stamp.mHostTime<=host{discontinuities+=1}
                }
                lastHost=stamp.mHostTime;lastSample=stamp.mSampleTime;lastOffset=offset;previousFrames=n/4
            }
            data.append(buffer.pointee.mAudioData.assumingMemoryBound(to:UInt8.self),count:n)
        }
        let done=data.count>=limit
        lock.unlock()
        if !done{
            let result=AudioQueueEnqueueBuffer(queue,buffer,0,nil)
            if result != noErr {lock.lock();error=result;lock.unlock()}
        }
    }
    func snapshot()->(Int,OSStatus){lock.lock();defer{lock.unlock()};return(data.count,error)}
    func timing()->[String:Any]{
        var timebase=mach_timebase_info_data_t();mach_timebase_info(&timebase)
        var out:[String:Any]=["version":1,"sampleRate":48000,"frames":data.count/4,"valid":timestampValid&&discontinuities==0&&firstHost != nil&&lastHost != nil&&lastOffset>0,"discontinuities":discontinuities,"lastOffset":lastOffset,"hostTimeNumer":timebase.numer,"hostTimeDenom":timebase.denom]
        if let a=firstHost,let b=lastHost,let x=firstSample,let y=lastSample{
            out["firstHostTicks"]=String(a);out["lastHostTicks"]=String(b);out["firstSampleTime"]=x;out["lastSampleTime"]=y
        }
        return out
    }
}
func checkInput(_ seconds:Double) throws -> (Data,[String:Any]) {
    guard seconds.isFinite,seconds>=8,seconds<=24 else{throw HostError.invalid("CHECK capture duration")}
    let sampleRate=48000.0
    var format=AudioStreamBasicDescription(mSampleRate:sampleRate,mFormatID:kAudioFormatLinearPCM,mFormatFlags:kAudioFormatFlagIsFloat|kAudioFormatFlagIsPacked,mBytesPerPacket:4,mFramesPerPacket:1,mBytesPerFrame:4,mChannelsPerFrame:1,mBitsPerChannel:32,mReserved:0)
    let input=CheckInputBuffer(Int(seconds*sampleRate)*4)
    var queue:AudioQueueRef?
    let status=AudioQueueNewInput(&format,{ user,q,b,stamp,_,_ in
        guard let user=user else{return}
        Unmanaged<CheckInputBuffer>.fromOpaque(user).takeUnretainedValue().receive(q,b,stamp.pointee)
    },Unmanaged.passUnretained(input).toOpaque(),nil,nil,0,&queue)
    guard status==noErr,let q=queue else{throw HostError.invalid("CHECK microphone queue: \(status)")}
    defer{AudioQueueStop(q,true);AudioQueueDispose(q,true)}
    for _ in 0..<4 {
        var b:AudioQueueBufferRef?
        let allocated=AudioQueueAllocateBuffer(q,4096*4,&b)
        guard allocated==noErr,let b=b else{throw HostError.invalid("CHECK microphone buffer: \(allocated)")}
        let enqueued=AudioQueueEnqueueBuffer(q,b,0,nil)
        guard enqueued==noErr else{throw HostError.invalid("CHECK microphone enqueue: \(enqueued)")}
    }
    let started=AudioQueueStart(q,nil)
    guard started==noErr else{throw HostError.invalid("CHECK microphone start: \(started)")}
    let end=Date(timeIntervalSinceNow:seconds+8)
    while Date()<end {
        let (count,error)=input.snapshot()
        guard error==noErr else{throw HostError.invalid("CHECK microphone: \(error)")}
        if count>=input.limit {AudioQueueStop(q,true);input.lock.lock();defer{input.lock.unlock()};return (input.data,input.timing())}
        Thread.sleep(forTimeInterval:0.02)
    }
    throw HostError.invalid("CHECK microphone timed out")
}
// AUTO Listen: one input-only AudioQueue for the entire explicitly enabled
// session. The input callback never waits for stdout, and bounded pending
// packets make backpressure visible through sequence/offset gaps.
final class AutoListenInput {
    let lock=NSLock()
    let targetBytes=192000*4 // approximately four seconds; whole AQ buffers
    var pending=Data()
    var queue:[(Data,[String:Any])]=[]
    var totalOffset:Int=0; var sequence:Int=0
    var firstSample:Double?; var lastSample:Double?; var previousSample:Double?
    var firstHost:UInt64?; var lastHost:UInt64?; var previousHost:UInt64?
    var previousFrames=0; var lastOffset=0; var gaps=0
    var sampleValid=true; var hostValid=true
    var error:OSStatus=noErr
    var timebase=mach_timebase_info_data_t()
    init(){pending.reserveCapacity(targetBytes+4096*4);mach_timebase_info(&timebase)}
    func receive(_ q:AudioQueueRef,_ buffer:AudioQueueBufferRef,_ stamp:AudioTimeStamp){
        lock.lock()
        let n=Int(buffer.pointee.mAudioDataByteSize),frames=n/4
        if n>0{
            let offset=pending.count/4
            let sampleOK=(stamp.mFlags.rawValue&1)==1 && stamp.mSampleTime.isFinite && n%4==0
            let hostOK=(stamp.mFlags.rawValue&2)==2 && stamp.mHostTime>0
            sampleValid=sampleValid && sampleOK;hostValid=hostValid && hostOK
            if sampleOK{
                if offset==0{firstSample=stamp.mSampleTime}
                if let previous=previousSample,abs(stamp.mSampleTime-previous-Double(previousFrames))>0.5{gaps+=1}
                previousSample=stamp.mSampleTime;lastSample=stamp.mSampleTime
            }else{previousSample=nil}
            if hostOK{
                if offset==0{firstHost=stamp.mHostTime}
                if let previous=previousHost,stamp.mHostTime<=previous{gaps+=1}
                previousHost=stamp.mHostTime;lastHost=stamp.mHostTime
            }else{previousHost=nil}
            lastOffset=offset;previousFrames=frames
            pending.append(buffer.pointee.mAudioData.assumingMemoryBound(to:UInt8.self),count:n)
            if pending.count>=targetBytes{
                sequence+=1
                var h:[String:Any]=["version":1,"sequence":sequence,"startOffset":totalOffset,"frames":pending.count/4,"sampleRate":48000,"sampleValid":sampleValid,"hostValid":hostValid,"discontinuities":gaps,"lastOffset":lastOffset,"hostTimeNumer":timebase.numer,"hostTimeDenom":timebase.denom]
                if let x=firstSample,let y=lastSample{h["firstSampleTime"]=x;h["lastSampleTime"]=y}
                if let x=firstHost,let y=lastHost{h["firstHostTicks"]=String(x);h["lastHostTicks"]=String(y)}
                if queue.count>=3{queue.removeFirst()} // sequence gap detected by consumer
                queue.append((pending,h));totalOffset+=pending.count/4
                pending=Data();pending.reserveCapacity(targetBytes+4096*4)
                firstSample=nil;lastSample=nil;firstHost=nil;lastHost=nil;lastOffset=0;gaps=0;sampleValid=true;hostValid=true
            }
        }
        lock.unlock()
        let result=AudioQueueEnqueueBuffer(q,buffer,0,nil)
        if result != noErr{lock.lock();error=result;lock.unlock()}
    }
    func pop()->((Data,[String:Any])?,OSStatus){
        lock.lock();defer{lock.unlock()}
        return (queue.isEmpty ? nil : queue.removeFirst(),error)
    }
}
func autoListenInput() throws {
    var format=AudioStreamBasicDescription(mSampleRate:48000,mFormatID:kAudioFormatLinearPCM,mFormatFlags:kAudioFormatFlagIsFloat|kAudioFormatFlagIsPacked,mBytesPerPacket:4,mFramesPerPacket:1,mBytesPerFrame:4,mChannelsPerFrame:1,mBitsPerChannel:32,mReserved:0)
    let input=AutoListenInput();var queue:AudioQueueRef?
    let status=AudioQueueNewInput(&format,{ user,q,b,stamp,_,_ in
        guard let user=user else{return}
        Unmanaged<AutoListenInput>.fromOpaque(user).takeUnretainedValue().receive(q,b,stamp.pointee)
    },Unmanaged.passUnretained(input).toOpaque(),nil,nil,0,&queue)
    guard status==noErr,let q=queue else{throw HostError.invalid("AUTO microphone queue: \(status)")}
    defer{AudioQueueStop(q,true);AudioQueueDispose(q,true)}
    for _ in 0..<4{
        var b:AudioQueueBufferRef?
        let status=AudioQueueAllocateBuffer(q,4096*4,&b)
        guard status==noErr,let b=b else{throw HostError.invalid("AUTO microphone buffer")}
        guard AudioQueueEnqueueBuffer(q,b,0,nil)==noErr else{throw HostError.invalid("AUTO microphone enqueue")}
    }
    guard AudioQueueStart(q,nil)==noErr else{throw HostError.invalid("AUTO microphone start")}
    let owner=getppid()
    while getppid()==owner{
        let (packet,error)=input.pop()
        guard error==noErr else{throw HostError.invalid("AUTO microphone: \(error)")}
        if let (data,meta)=packet{
            let h=try JSONSerialization.data(withJSONObject:meta)
            guard h.count<4096 else{throw HostError.invalid("AUTO capture header")}
            FileHandle.standardOutput.write(h);FileHandle.standardOutput.write(Data([10]));FileHandle.standardOutput.write(data)
        }else{Thread.sleep(forTimeInterval:0.01)}
    }
}
if CommandLine.arguments.count==2,CommandLine.arguments[1]=="--auto-listen"{
    do{try autoListenInput();exit(0)}catch{
        FileHandle.standardError.write(Data(("AUTO capture failed: \(error)\n").utf8));exit(1)
    }
}
let outputClockEpoch=UUID().uuidString
if CommandLine.arguments.count==3,["--check-capture","--check-capture-timed"].contains(CommandLine.arguments[1]) {
    do{
        guard let seconds=Double(CommandLine.arguments[2]) else{throw HostError.invalid("CHECK capture duration")}
        let (data,timing)=try checkInput(seconds)
        if CommandLine.arguments[1]=="--check-capture-timed" {
            let header=try JSONSerialization.data(withJSONObject:timing)
            guard header.count<4096 else{throw HostError.invalid("CHECK capture header")}
            FileHandle.standardOutput.write(header);FileHandle.standardOutput.write(Data([10]))
        }
        FileHandle.standardOutput.write(data)
        exit(0)
    }catch{
        FileHandle.standardError.write(Data(("CHECK capture failed: \(error)\n").utf8))
        exit(1)
    }
}

// Pulse MIT host of an independently installed Audio Unit. No Surge binary or code included.
func fourCC(_ s: String) -> UInt32 { s.utf8.reduce(0) { ($0 << 8) | UInt32($1) } }
enum HostError: Error { case unavailable, parameter(String), invalid(String), render }
struct Voice {
    let name: String
    let osc: Float
    let second: Bool
    let octave: Float
    let shape: Float
    let cutoff: Float
    let resonance: Float
    let attack: Float
    let decay: Float
    let sustain: Float
    let release: Float
    let gain: Float
}
// Original Pulse patches. Discrete selections are verified against AU display strings in configure().
let voices: [Voice] = [
    Voice(name:"Silk Lead",osc:0.055,second:false,octave:0.5,shape:0.5,cutoff:0.78,resonance:0.05,attack:0.3,decay:0.38,sustain:0.88,release:0.40,gain:0.82),
    Voice(name:"Ladder Bass",osc:0.005,second:true,octave:0.30,shape:0.2,cutoff:0.55,resonance:0.28,attack:0.05,decay:0.38,sustain:0.72,release:0.30,gain:0.99),
    Voice(name:"Slow Bloom",osc:0.005,second:true,octave:0.5,shape:0.68,cutoff:0.68,resonance:0.12,attack:0.52,decay:0.50,sustain:0.82,release:0.66,gain:0.99),
    Voice(name:"Glass Pluck",osc:0.005,second:false,octave:0.5,shape:0.85,cutoff:0.80,resonance:0.25,attack:0.005,decay:0.39,sustain:0.025,release:0.34,gain:0.99),
    Voice(name:"FM Glimmer",osc:0.505,second:false,octave:0.5,shape:0.50,cutoff:0.82,resonance:0.08,attack:0.06,decay:0.45,sustain:0.45,release:0.49,gain:0.88),
]
// Immutable index for the official 1.3.4 data set; no renumbering legacy voices 0...4.
struct FactoryVoice: Codable {
    let index:Int;let id:String;let path:String;let name:String;let category:String;let bank:String
}
let surgeDataRoot:URL = {
    if let root=ProcessInfo.processInfo.environment["PULSE_SURGE_DATA"] {return URL(fileURLWithPath:root,isDirectory:true)}
    return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/PULSE/SurgeXTData-1.3.4",isDirectory:true)
}()
let factoryVoices:[FactoryVoice] = {
    guard let data=try? Data(contentsOf:surgeDataRoot.appendingPathComponent("pulse-catalog-v1.json")),
          SHA256.hash(data:data).map({String(format:"%02x",$0)}).joined()=="41696dc8f7e8a1e3f5a0b22836a3c4bbd024c0025f415a2f2f208203a78bb276",
          let decoded=try? JSONDecoder().decode([FactoryVoice].self,from:data),
          decoded.count==3008,decoded.enumerated().allSatisfy({$0.element.index==$0.offset+5 && $0.element.id=="surge-1.3.4:"+$0.element.path && !$0.element.path.split(separator:"/").contains("..") && !$0.element.path.hasPrefix("/") && $0.element.path.hasSuffix(".fxp") && ($0.element.path.hasPrefix("patches_factory/") || $0.element.path.hasPrefix("patches_3rdparty/"))}) else {return []}
    return decoded
}()
let surgeNames=voices.map{$0.name}+factoryVoices.map{$0.name}
let surgeCatalog:[[String:Any]]=voices.enumerated().map{["index":$0.offset,"id":"pulse-surge:"+String($0.offset),"name":$0.element.name,"category":"PULSE","bank":"PULSE"]}+factoryVoices.map{["index":$0.index,"id":$0.id,"name":$0.name,"category":$0.category,"bank":$0.bank]}
func u32(_ data:Data,_ start:Int,_ little:Bool)->Int {
    guard start>=0,start+4<=data.count else{return -1}
    let b=(0..<4).map{Int(data[start+$0])}
    return little ? (b[0]|(b[1]<<8)|(b[2]<<16)|(b[3]<<24)) : ((b[0]<<24)|(b[1]<<16)|(b[2]<<8)|b[3])
}
// Four known historical 1.3.4 factory assets contain malformed XML text.
// Repair only their exact text bytes in the in-memory AU chunk; never edit
// the source FXP, oscillator data, tuning, modulation or audio parameters.
func compatibleFactoryChunk(_ input:Data,_ index:Int)->Data{
    let size=u32(input,4,true);guard input.count>=32,size>0,size<=input.count-32 else{return input}
    var xml=Data(input[32..<(32+size)])
    if [127,166,2626].contains(index),String(data:xml,encoding:.utf8)==nil{
        let high=xml.filter{$0>=128}
        let expected:UInt8=index==2626 ? 0xb5 : 0xb4
        guard high==Data([expected]) else{return input}
        var fixed=Data();for byte in xml {if byte==expected{fixed.append(0xc2)};fixed.append(byte)};xml=fixed
    } else if index==2705,let text=String(data:xml,encoding:.utf8),text.contains("Reverb Decay&#x10;"){
        xml=Data(text.replacingOccurrences(of:"Reverb Decay&#x10;",with:"Reverb Decay").utf8)
    } else {return input}
    guard String(data:xml,encoding:.utf8) != nil else{return input}
    var head=Data(input.prefix(32)),length=UInt32(xml.count).littleEndian
    withUnsafeBytes(of:&length){head.replaceSubrange(4..<8,with:$0)}
    head.append(xml);head.append(contentsOf:input[(32+size)...]);return head
}
func patchName(_ raw:Data)->String? {
    let size=u32(raw,4,true);guard raw.count>=32,raw.prefix(4)==Data("sub3".utf8),size>0,size<=raw.count-32,
        let xml=String(data:raw[32..<(32+size)],encoding:.utf8),
        let range=xml.range(of:#"<meta[^>]*\bname="[^"]*""#,options:.regularExpression) else{return nil}
    let meta=String(xml[range]);guard let name=meta.range(of:"name=\"") else{return nil}
    return String(meta[name.upperBound...].dropLast())
}
// Dexed 1.1.1 default bank, paired MIDI 48/60 velocity 100 and 0.08 fader.
// Pure transfer function: all historic 0..1 values remain identical. The
// last 0.2 is a manual +12 dB extension AFTER the lane limiter. The summed
// master limiter stays downstream; track level remains capped by master().
func factoryGainPlan(_ raw:Float)->(preDb:Float,postGain:Float){
    let v=max(0,min(1.2,raw)),x=max(0,min(1,(v-0.8)/0.2))
    let preDb:Float = v==0 ? -96 : 12.0+(v<=0.8 ? Float(20*log10(Double(v/0.8))) : x*6)
    let postDb=x*12+max(0,min(1,(v-1.0)/0.2))*12
    return (preDb,Float(pow(10.0,Double(postDb)/20.0)))
}
// Static per-voice trim: median Internal RMS reference, peak headroom, max +24 dB.
// This is upstream of the lane limiter and never changes user Gain, mixer or other tracks.
let dexedTrimDB: [String:Float] = ["Say Again.":15.5,"LAURIE":10.0,"Beatmehrdr":15.0,"PHAROH":13.0,"Chroma 5 Y":12.0,"Lavitar  Y":6.0,"SloSwl //Y":14.0,"OB GenvivY":8.5,"SAW EM UP":12.5,"LFORez ++Y":9.5,"ENCOUNTERS":6.0,"Thunder  3":10.5,"EchoEcho 3":10.5,"-ANALOG 1-":13.0,"P.ICE 25.1":13.5,"FLEXI    4":14.0,"ARP 2600":19.5,"Arp+BuzzRs":10.5,"TRW":17.5,"MIRIDOR 1":24.0,"DEVIL TACK":14.5,"RUMBLE   1":24.0,"CASCADE 21":24.0,"C,D,Eb,F":13.5,"TundStatc^":12.0,"-WOBBLE 1-":9.5,"FILTER-SWP":24.0,"SAHARA":13.5,"ELECTRON 1":15.5,"BANKS, T.":5.0,"Slow3D Pad":12.0,"LFO SWEEP":24.0]
final class Host {
    let instrument: AVAudioUnitMIDIInstrument
    let plugin: String
    let engine: AVAudioEngine
    let lane = AVAudioMixerNode()
    let meteredOutput = AVAudioMixerNode()
    let limiter: AVAudioUnitEffect
    let outputFilter=AVAudioUnitEQ(numberOfBands:1)
    let dexedBoost:AVAudioUnitEQ?
    let format: AVAudioFormat
    let pcmMode: Bool
    private var pcmRemainingFrames:Int?=nil
    private var pcmFrames:UInt64=0
    private var scheduled:[(frame:UInt64,action:() throws->Void)]=[]
    private var lateEvents:UInt64=0
    var voice = 0
    var legacyBase:[String:Any]?
    var loadedDefaults:[String:Float]?
    var factoryPostGain:Float=1
    var held: UInt8? = nil
    var generation = 0
    var level: Float = 0
    var muted = true
    var gainGeneration = 0
    var filter: Float = 0.5
    let offline: Bool
    init(shared:AVAudioEngine,sum:AVAudioMixerNode,bus:Int,plugin:String="surge") throws {
        self.plugin=plugin
        self.dexedBoost=plugin=="dexed" ? AVAudioUnitEQ(numberOfBands:1) : nil
        let offline=false,pcmMode=false,sampleRate=48000.0
        self.engine=shared;self.offline = offline;self.pcmMode=pcmMode
        guard let pcmFormat=AVAudioFormat(standardFormatWithSampleRate:sampleRate,channels:2) else{throw HostError.invalid("sampleRate")}
        format=pcmFormat
        var d=AudioComponentDescription(componentType:fourCC("aumu"),componentSubType:fourCC(plugin=="dexed" ? "Dexd":"SgXT"),componentManufacturer:fourCC(plugin=="dexed" ? "DGSB":"VmbA"),componentFlags:0,componentFlagsMask:0)
        guard AudioComponentFindNext(nil,&d) != nil else { throw HostError.unavailable }
        if plugin=="surge" && !factoryVoices.isEmpty {setenv("SURGE_DATA_HOME",surgeDataRoot.path,1)}
        instrument=AVAudioUnitMIDIInstrument(audioComponentDescription:d)
        let lim=AudioComponentDescription(componentType:kAudioUnitType_Effect,componentSubType:kAudioUnitSubType_PeakLimiter,componentManufacturer:kAudioUnitManufacturer_Apple,componentFlags:0,componentFlagsMask:0)
        limiter=AVAudioUnitEffect(audioComponentDescription:lim)
        engine.attach(instrument);engine.attach(limiter);engine.attach(outputFilter)
        let band=outputFilter.bands[0];band.filterType = .resonantLowPass;band.frequency=16000;band.bandwidth=2.5;band.bypass=false
        engine.connect(instrument,to:outputFilter,format:format)
        if let boost=dexedBoost {boost.bands[0].bypass=true;engine.attach(boost);engine.connect(outputFilter,to:boost,format:format);engine.connect(boost,to:limiter,format:format)} else {engine.connect(outputFilter,to:limiter,format:format)}
        engine.attach(lane);engine.connect(limiter,to:lane,format:format)
        // AVAudioMixing pan is applied on the destination's input. Observe the
        // neutral downstream mixer output, not the upstream pre-pan lane.
        engine.attach(meteredOutput);engine.connect(lane,to:meteredOutput,format:format)
        engine.connect(meteredOutput,to:sum,fromBus:0,toBus:AVAudioNodeBus(bus),format:format)
        lane.outputVolume=0
    }
    func param(_ name:String) throws -> AUParameter {
        guard let p=instrument.auAudioUnit.parameterTree?.allParameters.first(where:{$0.displayName==name}) else {throw HostError.parameter(name)}
        return p
    }
    func set(_ name:String,_ value:Float) throws {
        let p=try param(name); p.value=max(p.minValue,min(p.maxValue,value))
    }
    func select(_ name:String,_ value:Float,_ expected:String) throws {
        let p=try param(name);var v=value
        guard p.string(fromValue:&v).contains(expected) else {throw HostError.parameter(name+" expected "+expected)}
        p.value=v
    }
    // The AU rebuilds oscillator-specific parameters asynchronously after a type change.
    // Wait for the new tree before writing its shape; sine and FM2 need no classic Shape.
    func setClassicShape(_ value:Float) throws {
        for _ in 0..<30 {
            if let p=instrument.auAudioUnit.parameterTree?.allParameters.first(where:{$0.displayName=="A Osc 1 Shape"}) {
                p.value=max(p.minValue,min(p.maxValue,value));return
            }
            if offline { _=try render(1) }
            else { RunLoop.current.run(until:Date(timeIntervalSinceNow:0.01)) }
        }
        throw HostError.parameter("A Osc 1 Shape unavailable after oscillator change")
    }
    func dexedPresets()->[AUAudioUnitPreset]{instrument.auAudioUnit.factoryPresets ?? []}
    func configure(_ index:Int) throws {
        if plugin=="dexed" {
            let presets=dexedPresets();guard presets.indices.contains(index) else {throw HostError.invalid("Dexed preset")}
            panic(); instrument.auAudioUnit.currentPreset=presets[index];guard instrument.auAudioUnit.currentPreset?.number==presets[index].number else {throw HostError.invalid("Dexed preset not selected")};voice=index;cutoff(1);resonance(0);try setDexedGain(0.84);outputFilter.globalGain=dexedTrimDB[presets[index].name.trimmingCharacters(in:.whitespacesAndNewlines)] ?? 0;return
        }
        if index>=voices.count {
            guard factoryVoices.indices.contains(index-voices.count) else {throw HostError.invalid("Surge factory preset unavailable")}
            let item=factoryVoices[index-voices.count],url=surgeDataRoot.appendingPathComponent(item.path)
            let rawFile=try Data(contentsOf:url)
            let chunkSize=u32(rawFile,56,false)
            guard rawFile.count>60,rawFile.count<16*1024*1024,rawFile.prefix(4)==Data("CcnK".utf8),rawFile[8..<12]==Data("FPCh".utf8),chunkSize>32,(chunkSize==rawFile.count-60 || (chunkSize==rawFile.count-61 && rawFile.last==10)) else{throw HostError.invalid("Invalid Surge FXP")}
            let raw=compatibleFactoryChunk(Data(rawFile[60..<(60+chunkSize)]),index)
            guard let expected=patchName(raw),var state=instrument.auAudioUnit.fullState else {throw HostError.invalid("Invalid Surge patch state")}
            if legacyBase==nil{legacyBase=state}
            panic();state["jucePluginState"]=raw;instrument.auAudioUnit.fullState=state
            var verified=false
            for _ in 0..<40 {
                RunLoop.current.run(until:Date(timeIntervalSinceNow:0.01))
                if let actual=instrument.auAudioUnit.fullState?["jucePluginState"] as? Data,patchName(actual)==expected{verified=true;break}
            }
            guard verified else{throw HostError.invalid("Surge patch state did not verify")}
            voice=index;cutoff(1);resonance(0);setFactoryGain(0.8)
            var values:[String:Float]=["cutoff":1,"resonance":0]
            for (k,name) in ["attack":"A Amp EG Attack","decay":"A Amp EG Decay","sustain":"A Amp EG Sustain","release":"A Amp EG Release","gain":"A Volume"]{values[k]=try param(name).value}
            values["gain"]=0.8 // calibrated downstream gain; keep the original scene volume untouched
            loadedDefaults=values
            return
        }
        guard voices.indices.contains(index) else {throw HostError.invalid("voice")}
        panic();if voice>=voices.count,let base=legacyBase{instrument.auAudioUnit.fullState=base;RunLoop.current.run(until:Date(timeIntervalSinceNow:0.10))}
        loadedDefaults=nil;factoryPostGain=1
        let v=voices[index]
        try select("A Osc 1 Type",v.osc,index==0 ? "Sine":index==4 ? "FM2":"Classic")
        try select("A Osc 2 Type",0.005,"Classic")
        try set("A Osc 1 Octave",0.5)
        try set("A Osc 1 Volume",0.75)
        if (1...3).contains(index) { try setClassicShape(v.shape) }
        try set("A Osc 2 Mute",v.second ? 0:1);try set("A Osc 2 Octave",v.octave);try set("A Osc 2 Volume",0.4);try set("A Osc 2 Shape",0.31)
        try set("A Osc 3 Mute",1);try set("A Noise Mute",1)
        try select("A Filter 1 Type",0.055,"LP 24 dB")
        try set("A Filter 1 Resonance",v.resonance)
        try set("A Amp EG Attack",v.attack);try set("A Amp EG Decay",v.decay);try set("A Amp EG Sustain",v.sustain);try set("A Amp EG Release",v.release)
        try set("A Volume",v.gain)
        voice=index;try set("A Filter 1 Cutoff",v.cutoff);cutoff(v.cutoff);resonance(v.resonance)
        // Static voice compensation from identical-note offline measurements, upstream of the limiter.
        // Do not normalize the body of short plucks: that would destroy their transient dynamics.
        outputFilter.globalGain=[Float(12.5),17,16,14,15][index]
        master(level,muted) // remove any prior factory post gain on this idle/recycled voice
    }
    func parameters(_ values:[String:Any]) throws {
        let names=["attack":"A Amp EG Attack","decay":"A Amp EG Decay","sustain":"A Amp EG Sustain","release":"A Amp EG Release","gain":"A Volume"]
        for (key,raw) in values {
            let upper:Double=plugin=="surge" && voice>=voices.count && key=="gain" ? 1.2:1.0
            guard let value=raw as? Double,value.isFinite,value>=0,value<=upper else{throw HostError.invalid(key)}
            if key=="cutoff" {cutoff(Float(value))}
            else if key=="resonance" {resonance(Float(value))}
            else if plugin=="dexed" && key=="gain" {try setDexedGain(Float(value))}
            else if plugin=="surge" && voice>=voices.count && key=="gain" {setFactoryGain(Float(value))}
            else if plugin=="dexed" {throw HostError.invalid("Unsupported Dexed parameter")}
            else if let name=names[key] {try set(name,Float(value))}
            else {throw HostError.invalid(key)}
        }
    }
    // Factory gain reserve preserves both the calibrated 80% and historic 100%;
    // new >100% values add smooth downstream amplification, not pre-limiter
    // saturation. Final summed master limiter remains in the graph.
    func setFactoryGain(_ raw:Float){
        let plan=factoryGainPlan(raw)
        outputFilter.globalGain=plan.preDb
        factoryPostGain=plan.postGain
        master(level,muted)
    }
    // 80% = calibrated unity; 80..100% adds a bounded 0..18 dB pre-limiter boost.
    // This is a user-selected trim, not an envelope-dependent normalizer.
    func setDexedGain(_ raw:Float)throws {
        let value=max(0,min(1,raw))
        try set("Output",min(1,value/0.8))
        dexedBoost?.globalGain=max(0,min(18,(value-0.8)*90))
    }
    // Full audible range, consistently downstream of every patch. Final Apple limiter remains after EQ.
    func cutoff(_ value:Float) {filter=max(0,min(1,value));outputFilter.bands[0].frequency=Float(30*pow(600,Double(filter)))}
    func resonance(_ value:Float) {outputFilter.bands[0].bandwidth=3-2.35*max(0,min(1,value))}
    func master(_ level:Float,_ muted:Bool) {
        self.level=max(0,min(1,level));self.muted=muted;gainGeneration+=1;let g=gainGeneration
        let target:Float=muted ? 0:min(1,self.level*0.7*factoryPostGain)
        if offline {lane.outputVolume=target;return}
        let from=lane.outputVolume
        for i in 1...5 {
            DispatchQueue.main.asyncAfter(deadline:.now()+Double(i)*0.004){[weak self] in
                guard let self=self,self.gainGeneration==g else{return}
                self.lane.outputVolume=from+(target-from)*Float(i)/5
            }
        }
    }
    func note(_ n:UInt8,_ vel:UInt8) {
        pcmRemainingFrames=nil;generation+=1
        if held==n {return}
        if let old=held {instrument.stopNote(old,onChannel:0)}
        instrument.startNote(n,withVelocity:vel,onChannel:0);held=n
    }
    func pulse(_ n:UInt8,_ vel:UInt8,_ duration:Double) {
        off();note(n,vel);let g=generation
        if pcmMode{pcmRemainingFrames=max(1,Int(max(0.005,min(duration,4))*format.sampleRate));return}
        DispatchQueue.main.asyncAfter(deadline:.now()+max(0.005,min(duration,4))){[weak self] in
            guard let self=self,self.generation==g else{return};self.off()
        }
    }
    func off(){pcmRemainingFrames=nil;generation+=1;if let n=held{instrument.stopNote(n,onChannel:0);held=nil}}
    func panic(){off();instrument.sendController(123,withValue:0,onChannel:0);instrument.sendController(120,withValue:0,onChannel:0)}
    func shutdown(){scheduled.removeAll();gainGeneration+=1;lane.outputVolume=0;panic()}
    func schedule(_ raw:Any?,_ action:@escaping ()throws->Void)throws{
        guard pcmMode,let at=raw as? Double else{try action();return}
        guard at.isFinite,at>=0,at.rounded()==at,at<Double(pcmFrames)+format.sampleRate*2 else{throw HostError.invalid("atFrame")}
        let frame=UInt64(at)
        if frame<=pcmFrames{if frame<pcmFrames{lateEvents+=1};try action();return}
        guard scheduled.count<512 else{throw HostError.invalid("event queue full")}
        let i=scheduled.firstIndex(where:{$0.frame>frame}) ?? scheduled.count
        scheduled.insert((frame:frame,action:action),at:i)
    }
    func clearSchedule(){scheduled.removeAll()}
    func stats()->[String:Any]{["ok":true,"renderedFrames":pcmFrames,"lateEvents":lateEvents,"pendingEvents":scheduled.count]}
    // Explicit PCM pull mode for shared audio graph research. No physical device output.
    // Float32 interleaved LR, bounded 1..1024 frame blocks, monotonically numbered.
    func renderPCM(_ frames:Int)throws->[String:Any]{
        guard pcmMode,frames>=1,frames<=1024 else{throw HostError.invalid("render_pcm")}
        guard let buf=AVAudioPCMBuffer(pcmFormat:engine.manualRenderingFormat,frameCapacity:1024) else{throw HostError.render}
        var output=[Float](repeating:0,count:2*frames)
        let first=pcmFrames
        var remaining=frames,offset=0
        while remaining>0{
            let cursor=first+UInt64(offset)
            while let event=scheduled.first,event.frame<=cursor{scheduled.removeFirst();try event.action()}
            let until=scheduled.first.map{Int(min(UInt64(remaining),$0.frame-cursor))} ?? remaining
            let n=min(remaining,pcmRemainingFrames ?? remaining,until)
            guard n>0,try engine.renderOffline(AVAudioFrameCount(n),to:buf) == .success,Int(buf.frameLength)==n,let samples=buf.floatChannelData else{throw HostError.render}
            for i in 0..<n{let l=samples[0][i],r=samples[1][i];guard l.isFinite && r.isFinite else{throw HostError.render};output[2*(offset+i)]=l;output[2*(offset+i)+1]=r}
            remaining-=n;offset+=n
            if let gate=pcmRemainingFrames{if gate<=n{off()}else{pcmRemainingFrames=gate-n}}
        }
        pcmFrames+=UInt64(frames)
        let data=output.withUnsafeBufferPointer{Data(buffer:$0)}
        return ["ok":true,"pcm":data.base64EncodedString(),"frames":frames,"sampleRate":format.sampleRate,"firstFrame":first,"channels":2,"lateEvents":lateEvents]
    }
    func render(_ chunks:Int) throws -> (Double,Double,Int) {
        let buf=AVAudioPCMBuffer(pcmFormat:engine.manualRenderingFormat,frameCapacity:1024)!
        var sum=0.0,peak=0.0,n=0
        for _ in 0..<chunks {
            guard try engine.renderOffline(1024,to:buf) == .success else{throw HostError.render}
            guard let channels=buf.floatChannelData else{throw HostError.render}
            for c in 0..<Int(buf.format.channelCount){for i in 0..<Int(buf.frameLength){let x=Double(channels[c][i]);guard x.isFinite else {throw HostError.render};sum+=x*x;peak=max(peak,abs(x));n+=1}}
        }
        return (sqrt(sum/Double(max(1,n))),peak,n)
    }
}
// The telemetry queue and command queue share stdout, but never the audio render thread.
let wireLock=NSLock()
func emit(_ d:[String:Any],prefix:String="PULSE_AU ") {
 guard let json=try? JSONSerialization.data(withJSONObject:d) else{return}
 var data=Data(prefix.utf8);data.append(json);data.append(10)
 wireLock.lock();defer{wireLock.unlock()}
 data.withUnsafeBytes{raw in
  guard let head=raw.baseAddress else{return}
  var sent=0
  while sent<raw.count{
   let n=Darwin.write(STDOUT_FILENO,head.advanced(by:sent),raw.count-sent)
   if n<0 && errno==EINTR{continue}
   if n<=0{return}
   sent+=n
  }
 }
}

final class NativeInternal {
 let source:AVAudioSourceNode
 let lane=AVAudioMixerNode()
 let meteredOutput=AVAudioMixerNode()
 let track:Int
 var gainGeneration=0
 init(track:Int,preset:Int,engine:AVAudioEngine,sum:AVAudioMixerNode,format:AVAudioFormat)throws{
    self.track=track
    guard pi_init(Int32(track),Int32(preset))==1 else{throw HostError.invalid("internal init")}
    source=AVAudioSourceNode(format:format){_,time,frames,raw in
        let list=UnsafeMutableAudioBufferListPointer(raw)
        guard list.count==2,let l=list[0].mData?.assumingMemoryBound(to:Float.self),let r=list[1].mData?.assumingMemoryBound(to:Float.self) else{return -50}
        let sample=time.pointee.mSampleTime
        let result=sample.isFinite && sample>=0 ? pi_render_at(Int32(track),l,r,frames,UInt64(sample)) : pi_render(Int32(track),l,r,frames)
        return result==1 ? noErr : -50
    }
    engine.attach(source);engine.attach(lane);engine.connect(source,to:lane,format:format)
    engine.attach(meteredOutput);engine.connect(lane,to:meteredOutput,format:format)
    engine.connect(meteredOutput,to:sum,fromBus:0,toBus:AVAudioNodeBus(track),format:format);lane.outputVolume=0
 }
 func volume(_ level:Float,_ muted:Bool) {
    gainGeneration+=1;let g=gainGeneration,from=lane.outputVolume,target=muted ? 0:max(0,min(1,level))
    for i in 1...5 {DispatchQueue.main.asyncAfter(deadline:.now()+Double(i)*0.004){[weak self] in guard let self=self,self.gainGeneration==g else{return};self.lane.outputVolume=from+(target-from)*Float(i)/5}}
 }
}
// Control-rate automation uses the renderer's published musical phase, not a
// wall-clock counter. No callback work or memory allocation is added to sc_render.
struct MixAutoPoint { let phase:Double; let value:Double }
struct MixAutoLane {
 let level:Double,pan:Double; let muted:Bool,solo:Bool,audible:Bool,playing:Bool
 let curves:[String:[MixAutoPoint]]
 func value(_ key:String,_ phase:Double?,_ base:Double)->Double {
  guard let phase=phase,let points=curves[key],!points.isEmpty else{return base}
  var lo=0,hi=points.count
  while lo+1<hi {let mid=(lo+hi)/2;if points[mid].phase<=phase{lo=mid}else{hi=mid}}
  let a=points[lo];if key=="muted"||points.count==1{return a.value}
  let b=lo+1<points.count ? points[lo+1] : MixAutoPoint(phase:1,value:points[0].value)
  return a.value+(b.value-a.value)*(max(a.phase,phase)-a.phase)/(b.phase-a.phase)
 }
}
// A single arrangement/mixer clock, independent of all lane phases.
struct GlobalMixPoint {let frame:Double,value:Double}
struct GlobalMixTimeline {
 var origin:UInt64?;let duration:UInt64,loop:Bool
 let tracks:[[String:[GlobalMixPoint]]]
 func position(_ clock:UInt64)->Double? {
  guard let origin=origin,clock>=origin else{return nil}
  let elapsed=clock-origin;return Double(loop ? elapsed%duration : min(elapsed,duration))
 }
 func value(_ track:Int,_ key:String,_ frame:Double?,_ base:Double)->Double {
  guard let frame=frame,let points=tracks[track][key],!points.isEmpty else{return base}
  var lo=0,hi=points.count
  while lo+1<hi {let mid=(lo+hi)/2;if points[mid].frame<=frame{lo=mid}else{hi=mid}}
  let a=points[lo];if key=="muted"||lo+1>=points.count{return a.value}
  let b=points[lo+1];return a.value+(b.value-a.value)*(frame-a.frame)/(b.frame-a.frame)
 }
}
func parseGlobalTimeline(_ v:Any)throws->GlobalMixTimeline? {
 if v is NSNull{return nil}
 guard let raw=v as? [String:Any],raw["version"] as? Int==1,let duration=raw["durationFrames"] as? Double,duration.isFinite,duration>=1,duration<=9_007_199_254_740_991,duration.rounded()==duration,let loop=raw["loop"] as? Bool,let lanes=raw["tracks"] as? [[String:Any]],lanes.count==12 else{throw HostError.invalid("global automation timeline")}
 let origin:UInt64?
 if let value=raw["originFrame"],!(value is NSNull){guard let n=value as? Double,n.isFinite,n>=0,n<=9_007_199_254_740_991,n.rounded()==n else{throw HostError.invalid("global automation origin")};origin=UInt64(n)}else{origin=nil}
 var result=[[String:[GlobalMixPoint]]](),total=0
 for lane in lanes{
  var curves=[String:[GlobalMixPoint]]()
  for (key,val) in lane{
   guard ["level","pan","muted"].contains(key),let rows=val as? [[String:Any]],!rows.isEmpty else{throw HostError.invalid("global automation curve")}
   total+=rows.count;guard total<=1_000_000 else{throw HostError.invalid("automation storage safety limit")}
   var points=[GlobalMixPoint]();points.reserveCapacity(rows.count);var previous = -1.0
   for row in rows{
    guard let frame=row["frame"] as? Double,frame.isFinite,frame.rounded()==frame,frame>=0,frame<=duration,frame>previous,(previous>=0||frame==0),let value=row["value"] as? Double,value.isFinite,value>=(key=="pan" ? -1:0),value<=1,(key != "muted"||value==0||value==1) else{throw HostError.invalid("global automation point")}
    points.append(GlobalMixPoint(frame:frame,value:value));previous=frame
   }
   curves[key]=points
  }
  result.append(curves)
 }
 return GlobalMixTimeline(origin:origin,duration:UInt64(duration),loop:loop,tracks:result)
}
struct BatchPlan {
 let track:Int32,epoch:UInt64,length:Int32;let bpm:Double,events:[SCEvent]
}
func decodeBatchPlan(_ d:[String:Any])throws->BatchPlan{
 guard let track=d["track"] as? Int,(0..<12).contains(track),let raw=d["epoch"] as? Double,raw>=1,raw<=9_007_199_254_740_991,raw.rounded()==raw,let len=d["length"] as? Int,(1...256).contains(len),let bpm=d["bpm"] as? Double,bpm.isFinite,(20...300).contains(bpm),let events=d["events"] as? [[String:Any]],events.count<=8192 else{throw HostError.invalid("batch plan")}
 var native=[SCEvent]();native.reserveCapacity(events.count)
 for e in events{
  guard let st=e["step"] as? Double,st.isFinite,let kind=e["op"] as? String else{throw HostError.invalid("batch event")}
  let typ:Int32
  switch kind {case "off":typ=0;case "hold":typ=1;case "pulse":typ=2;default:throw HostError.invalid("batch event op")}
  let note=e["note"] as? Int ?? 0,vel=e["velocity"] as? Int ?? 0
  guard (0..<128).contains(note),(0..<128).contains(vel) else{throw HostError.invalid("batch event note")}
  native.append(SCEvent(step:st,op:typ,note:Int32(note),velocity:Int32(vel),gateSteps:e["gateSteps"] as? Double ?? 0,intervalSteps:e["intervalSteps"] as? Double ?? 0))
 }
 return BatchPlan(track:Int32(track),epoch:UInt64(raw),length:Int32(len),bpm:bpm,events:native)
}
func parseMixAutoLane(_ row:[String:Any])throws->MixAutoLane{
 guard let level=row["level"] as? Double,level.isFinite,(0...1).contains(level),let pan=row["pan"] as? Double,pan.isFinite,(-1...1).contains(pan),let muted=row["muted"] as? Bool,let solo=row["solo"] as? Bool,let audible=row["audible"] as? Bool,let playing=row["playing"] as? Bool,let raw=row["automation"] as? [String:Any] else{throw HostError.invalid("automation lane")}
 var curves=[String:[MixAutoPoint]]()
 for (key,value) in raw {
  guard ["level","pan","muted"].contains(key),let rows=value as? [[String:Any]],(1...4096).contains(rows.count) else{throw HostError.invalid("automation curve")}
  var points=[MixAutoPoint]();var previous = -1.0
  for row in rows {
   guard let phase=row["phase"] as? Double,phase.isFinite,phase>=0,phase<1,phase>previous,(previous>=0||phase==0),let v=row["value"] as? Double,v.isFinite,v>=(key=="pan" ? -1:0),v<=1,(key != "muted"||v==0||v==1) else{throw HostError.invalid("automation point")}
   previous=phase;points.append(MixAutoPoint(phase:phase,value:v))
  }
  curves[key]=points
 }
 return MixAutoLane(level:level,pan:pan,muted:muted,solo:solo,audible:audible,playing:playing,curves:curves)
}
func meterRead(_ i:Int)->[String:Any]? {
 var values=[Float](repeating:0,count:4);var frames:UInt64=0
 guard pm_read(Int32(i),&values,&frames) != 0 else{return nil}
 return ["peakL":values[0],"peakR":values[1],"rmsL":values[2],"rmsR":values[3],"frames":frames]
}
func installMeter(_ node:AVAudioNode,_ i:Int)->String{
 // AVAudioEngine's installTap coalesces actual 512-frame blocks into 4800-frame
 // bursts on macOS. Observe the actual output render buffer on the v2 mixer instead.
 if #available(macOS 11.0,*),let bridge=node.auAudioUnit as? AUAudioUnitV2Bridge,
    pm_attach(bridge.audioUnit,Int32(i))==noErr{return "render"}
 node.installTap(onBus:0,bufferSize:512,format:nil){buf,t in
  if let data=buf.floatChannelData,buf.format.channelCount==2{
   pm_write(Int32(i),data[0],data[1],buf.frameLength)
  }
 }
 return "tap"
}
func meterSnapshot(_ modes:[String])->[String:Any]{
 var stats=[UInt64](repeating:0,count:8);pm_render_read(&stats)
 let phases=(0..<12).map{i -> [String:Double] in var v=[Double](repeating:0,count:5);sc_phase(Int32(i),&v);return ["position":v[0],"cycle":v[1],"length":v[2],"epoch":v[3],"note":v[4],"bpm":sc_bpm(Int32(i))]}
 return ["ok":true,"clockFrame":sc_latest_frame(),"transport":phases,"meterModes":modes,"tracks":(0..<12).map{meterRead($0) as Any? ?? NSNull()},"master":meterRead(12) as Any? ?? NSNull(),"render":["callbacks":stats[0],"frames":stats[1],"gapFrames":stats[2],"steadyGapFrames":stats[3],"misses":stats[4],"steadyMisses":stats[5],"errors":stats[6],"maxRenderMs":Double(stats[7])/1_000_000]]
}

do {
 let engine=AVAudioEngine(),sum=AVAudioMixerNode()
 let fmt=AVAudioFormat(standardFormatWithSampleRate:48000,channels:2)!
 let finalLimiter=AVAudioUnitEffect(audioComponentDescription:AudioComponentDescription(componentType:kAudioUnitType_Effect,componentSubType:kAudioUnitSubType_PeakLimiter,componentManufacturer:kAudioUnitManufacturer_Apple,componentFlags:0,componentFlagsMask:0))
 // If the optional Apple AU is unavailable, retain the original dry graph.
 let masterLoud=try? MasterLoud()
 let preLimiter:AVAudioMixerNode
 engine.attach(sum);engine.attach(finalLimiter)
 if let loud=masterLoud {
   preLimiter=AVAudioMixerNode();engine.attach(loud.effect);engine.attach(preLimiter)
   engine.connect(sum,to:loud.effect,format:fmt);engine.connect(loud.effect,to:preLimiter,format:fmt)
 }else{preLimiter=sum}
 engine.connect(preLimiter,to:finalLimiter,format:fmt);engine.connect(finalLimiter,to:engine.mainMixerNode,format:fmt)
 engine.mainMixerNode.outputVolume=CommandLine.arguments.contains("--silent-test") ? 0:1
 var hosts:[Int:Host]=[:]
 // One owner per lane. A new native graph is prepared from a validated
 // assignment list before the Rust supervisor swaps it with the idle graph.
 // No argument preserves the historical diagnostic mapping for existing tests.
 let defaultsSurge=[1:3,4:4,5:1,7:1]
 let defaultsInternal=[0:5,2:0,3:1,6:1,8:1,9:2,10:0,11:0]
 var planned=[Int:Int](),internalPlan=[Int:Int](),patches=[Int:[String:Any]](),plugins=[Int:String]()
 if let arg=CommandLine.arguments.first(where:{$0.hasPrefix("--layout-json=")}) {
   let raw=String(arg.dropFirst("--layout-json=".count))
   guard let data=raw.data(using:.utf8),let lanes=try JSONSerialization.jsonObject(with:data) as? [[String:Any]],lanes.count==12 else{throw HostError.invalid("engine layout must contain 12 lanes")}
   for (id,lane) in lanes.enumerated(){
     guard let eng=lane["engine"] as? String,let preset=lane["preset"] as? Int,preset>=0 else{throw HostError.invalid("lane assignment")}
     if eng=="surge"{guard surgeNames.indices.contains(preset) else{throw HostError.invalid("Surge preset")};planned[id]=preset;plugins[id]=eng}
     else if eng=="dexed"{guard (0..<32).contains(preset) else{throw HostError.invalid("Dexed preset")};planned[id]=preset;plugins[id]=eng}
     else if eng=="internal"{guard preset<Int(pi_preset_count()) else{throw HostError.invalid("Internal preset")};internalPlan[id]=preset}
     else{throw HostError.invalid("unsupported engine "+eng)}
     if let patch=lane["patch"] as? [String:Any]{patches[id]=patch}
   }
 }else{planned=defaultsSurge;internalPlan=defaultsInternal}
 let layout=(0..<12).map { planned[$0] != nil ? (plugins[$0] ?? "surge") : "internal" }
 var internals:[Int:NativeInternal]=[:]
 // Every opted-in Surge lane has a fixed mixer and an independent standby.
 // The graph is built while stopped; voice changes never connect/disconnect nodes.
 let proofTrack=CommandLine.arguments.first(where:{$0.hasPrefix("--voice-switch-proof-track=")}).flatMap{Int($0.split(separator:"=").last ?? "")}
 let liveVoices=CommandLine.arguments.contains("--live-voices")
 var pairs=[Int:[Host]](),pairMixers=[Int:AVAudioMixerNode](),pendingVoice=[Int:UInt64]()
 func voiceStatus(_ track:Int)->[UInt64]{var v=[UInt64](repeating:0,count:5);sc_voice_status(Int32(track),&v);return v}
 func activeHost(_ track:Int)->Host?{if let pair=pairs[track]{return pair[Int(voiceStatus(track)[2])]};return hosts[track]}
 func cancelVoice(_ track:Int)throws{
   for _ in 0..<25{if sc_cancel_voice(Int32(track))==1{pendingVoice.removeValue(forKey:track);return};RunLoop.current.run(until:Date(timeIntervalSinceNow:0.004))}
   throw HostError.invalid("Voice transition in progress; retry")
 }
 func voiceInfo(_ track:Int)->[String:Any]{
   let v=voiceStatus(track),h=activeHost(track)!,pending=pendingVoice[track] ?? 0
   return ["ok":true,"serial":v[0],"frame":v[1],"slot":v[2],"voice":h.voice,"pending":pending==v[0] ? 0:pending,"slotNotes":[v[3],v[4]],"toneDefaults":h.loadedDefaults ?? [:]]
 }
 for (track,_) in planned.sorted(by:{$0.key<$1.key}){
   if (liveVoices||track==proofTrack) && layout[track]=="surge"{
     let mixer=AVAudioMixerNode();engine.attach(mixer);engine.connect(mixer,to:sum,fromBus:0,toBus:AVAudioNodeBus(track),format:fmt)
     let a=try Host(shared:engine,sum:mixer,bus:0),b=try Host(shared:engine,sum:mixer,bus:1)
     pairMixers[track]=mixer;pairs[track]=[a,b];hosts[track]=a
   } else { hosts[track]=try Host(shared:engine,sum:sum,bus:track,plugin:plugins[track] ?? "surge") }
 }
 var meterModes=[String](repeating:"none",count:13)
 for (track,h) in hosts{
   if #available(macOS 11.0,*),let mixer=pairMixers[track],let bridge=mixer.auAudioUnit as? AUAudioUnitV2Bridge,let pair=pairs[track] {
     meterModes[track]=installMeter(mixer,track)
     guard sc_attach_dual_midi(bridge.audioUnit,pair[0].instrument.audioUnit,pair[1].instrument.audioUnit,Int32(track))==noErr else{throw HostError.invalid("dual MIDI attachment")}
   }else{meterModes[track]=installMeter(h.meteredOutput,track);guard sc_attach_midi(h.instrument.audioUnit,Int32(track))==noErr else{throw HostError.invalid("Surge native clock attachment")}}
 }
 for (track,preset) in internalPlan.sorted(by:{$0.key<$1.key}){let n=try NativeInternal(track:track,preset:preset,engine:engine,sum:sum,format:fmt);internals[track]=n;meterModes[track]=installMeter(n.meteredOutput,track)}
 meterModes[12]=installMeter(preLimiter,12) // actual signal after optional LOUD, before master limiter
 let renderUnit=sum.auAudioUnit
 let _observer=renderUnit.token(byAddingRenderObserver:{flags,t,n,bus in pm_render(flags.rawValue,t.pointee.mSampleTime,t.pointee.mFlags.rawValue & 1,n)})
 pm_render_init()
 engine.prepare();try engine.start()
 for (track,preset) in planned.sorted(by:{$0.key<$1.key}){try hosts[track]!.configure(preset);if let patch=patches[track],!patch.isEmpty{try hosts[track]!.parameters(patch)}}
 // Validate all persisted Internal patch values before reporting readiness.
 for (track,_) in internalPlan {
   if let patch=patches[track], !patch.isEmpty {
     guard let v=patch as? [String:Double],let a=v["attack"],let d=v["decay"],let su=v["sustain"],let r=v["release"],let c=v["cutoff"],let q=v["resonance"],let g=v["gain"],pi_tone(Int32(track),PITone(attack:a,decay:d,sustain:su,release:r,cutoff:c,resonance:q,gain:g))==1 else{throw HostError.invalid("Internal patch")}
   }
 }
 RunLoop.current.run(until:Date(timeIntervalSinceNow:0.25))
 
 let defaults=voices.map{["attack":$0.attack,"decay":$0.decay,"sustain":$0.sustain,"release":$0.release,"cutoff":$0.cutoff,"resonance":$0.resonance,"gain":$0.gain]}
 func ready(_ h:Host)->[String:Any]{
   if h.plugin=="dexed" { return ["ok":true,"ready":true,"presets":h.dexedPresets().map{$0.name.trimmingCharacters(in:.whitespacesAndNewlines)},"voice":h.voice,"plugin":"dexed","capabilities":["notes","sampleClock","pan","level","cutoff","resonance","gain"],"proofOnly":false] }
   return ["ok":true,"ready":true,"presets":surgeNames,"defaults":defaults,"voice":h.voice,"catalog":surgeCatalog,"toneDefaults":h.loadedDefaults ?? [:]]
 }
 var pluginCatalogs:[String:Any]=hosts.values.first(where:{$0.plugin=="dexed"}).map{["dexed":ready($0)]} ?? [:]
 if !factoryVoices.isEmpty {pluginCatalogs["surge"]=["presets":surgeNames,"catalog":surgeCatalog]}
 let laneToneDefaults:[Any]=(0..<12).map{track in hosts[track]?.loadedDefaults ?? [:]}
 let prepared:[String:Any]=["masterLoudAvailable":masterLoud != nil,"pluginCatalogs":pluginCatalogs,"ok":true,"ready":true,"presets":surgeNames,"defaults":defaults,"voice":0,"laneToneDefaults":laneToneDefaults,"liveVoiceTracks":Array(pairs.keys).sorted(),"layout":layout,"lanePresets":(0..<12).map{planned[$0] ?? internalPlan[$0] ?? 0}]
 emit(prepared)
 var autoLanes:[MixAutoLane]?;var autoMaster=0.25;var autoMasterMuted=false
 var autoLast=[Int:(Double,Double,Bool)]();var globalTimeline:GlobalMixTimeline?
 func applyAutomation(){
  guard let lanes=autoLanes else{return}
  let frame=globalTimeline?.position(sc_latest_frame())
  let values=lanes.enumerated().map{(track,lane)->(Double,Double,Bool) in
   if let timeline=globalTimeline{return (timeline.value(track,"level",frame,lane.level),timeline.value(track,"pan",frame,lane.pan),timeline.value(track,"muted",frame,lane.muted ? 1:0)>=0.5)}
   var p=[Double](repeating:0,count:5);if lane.playing && !lane.curves.isEmpty{sc_phase(Int32(track),&p)}
   let phase:Double?=p[2]>0&&p[3]>0 ? max(0,min(1-1e-9,p[0]/p[2])) : nil
   return (lane.value("level",phase,lane.level),lane.value("pan",phase,lane.pan),lane.value("muted",phase,lane.muted ? 1:0)>=0.5)
  }
  let anySolo=lanes.enumerated().contains{index,lane in lane.solo && !values[index].2}
  for (i,lane) in lanes.enumerated(){
   let (level,pan,muted)=values[i];let off=autoMasterMuted || muted || !lane.audible || (anySolo && !lane.solo)
   let gain=autoMaster*level/12
   let prior=autoLast[i];let gainChanged=prior==nil||abs(prior!.0-gain)>0.00001||prior!.2 != off
   let panChanged=prior==nil||abs(prior!.1-pan)>0.0001
   if gainChanged||panChanged{
    if let n=internals[i]{if gainChanged{n.volume(Float(gain),off)};if panChanged{n.lane.pan=Float(pan)}}
    if let h=hosts[i]{for item in pairs[i] ?? [h]{if gainChanged{item.master(Float(gain),off)};if panChanged{item.lane.pan=Float(pan)}}}
    autoLast[i]=(gain,pan,off)
   }
  }
 }
 // One low-frequency main-queue update with existing 20ms smoothing.
 let automationTimer=DispatchSource.makeTimerSource(queue:.main)
 automationTimer.schedule(deadline:.now()+0.02,repeating:0.02,leeway:.milliseconds(3))
 automationTimer.setEventHandler{applyAutomation()};automationTimer.resume()
 let telemetryQueue=DispatchQueue(label:"pulse.native.meters",qos:.utility)
 let telemetryTimer=DispatchSource.makeTimerSource(queue:telemetryQueue)
 let modes=meterModes
 telemetryTimer.schedule(deadline:.now(),repeating:.milliseconds(33),leeway:.milliseconds(2))
 telemetryTimer.setEventHandler{emit(meterSnapshot(modes),prefix:"PULSE_METERS ")}
 telemetryTimer.resume()
 DispatchQueue.global().async {
   while let line=readLine(){
    DispatchQueue.main.sync {
      do {
       guard let data=line.data(using:.utf8),let d=try JSONSerialization.jsonObject(with:data) as? [String:Any],let op=d["op"] as? String else{throw HostError.invalid("command")}
       func num(_ key:String)throws->Double{guard let n=d[key] as? Double,n.isFinite else{throw HostError.invalid(key)};return n}
       func midi(_ key:String)throws->UInt8{let n=try num(key);guard n>=0 && n<=127 && n.rounded()==n else{throw HostError.invalid(key)};return UInt8(n)}
       if op=="master_loud_status"{
         if let loud=masterLoud{emit(try loud.status())}else{emit(["ok":true,"available":false])};return
       }
       if op=="master_loud"{
         guard let loud=masterLoud,let enabled=d["enabled"] as? Bool else{throw HostError.invalid("Master LOUD unavailable or invalid")}
         try loud.setEnabled(enabled)
         emit(try loud.status());return
       }
       if op=="automation_mix"{
         guard let raw=d["tracks"] as? [[String:Any]],raw.count==12,let master=d["master"] as? Double,master.isFinite,(0...1).contains(master),let muted=d["masterMuted"] as? Bool else{throw HostError.invalid("automation mix")}
         let candidate=try raw.map(parseMixAutoLane) // validate before replacing current config
         var nextTimeline:GlobalMixTimeline?;if let payload=d["timeline"]{nextTimeline=try parseGlobalTimeline(payload)}else{nextTimeline=globalTimeline}
         if let rawOrigin=d["timelineOrigin"] {
          if rawOrigin is NSNull{nextTimeline?.origin=nil}
          else {guard let n=rawOrigin as? Double,n.isFinite,n>=0,n<=9_007_199_254_740_991,n.rounded()==n else{throw HostError.invalid("automation origin")};nextTimeline?.origin=UInt64(n)}
         }
         autoLanes=candidate;globalTimeline=nextTimeline;autoMaster=master;autoMasterMuted=muted;applyAutomation();emit(["ok":true]);return
       }
       if op=="stats"{emit(meterSnapshot(modes));return}
       if op=="layout_ready"{emit(prepared);return}
       if op=="transport_idle"{emit(["ok":true,"idle":(0..<12).allSatisfy{sc_is_idle(Int32($0))==1}]);return}
       if op=="transport_batch_start"{
         guard let rows=d["plans"] as? [[String:Any]],(1...12).contains(rows.count),let countIn=d["countIn"] as? Bool else{throw HostError.invalid("batch plans")}
         let plans=try rows.map(decodeBatchPlan);let autoPlay=d["autoPlay"] as? Bool ?? false
         if autoPlay&&globalTimeline==nil{throw HostError.invalid("automation timeline not preloaded")}
         guard Set(plans.map{$0.track}).count==plans.count,let bpm=plans.first?.bpm,plans.allSatisfy({$0.bpm==bpm}) else{throw HostError.invalid("batch requires distinct tracks and common tempo")}
         var acquired=false
         for _ in 0..<12{if sc_batch_begin()==1{acquired=true;break};RunLoop.current.run(until:Date(timeIntervalSinceNow:0.004))}
         guard acquired else{throw HostError.invalid("batch requires fully stopped native transport")}
         do{
          for plan in plans{
           guard plan.events.withUnsafeBufferPointer({sc_submit_phase(plan.track,plan.epoch,0,plan.bpm,plan.length,0,$0.baseAddress,Int32($0.count))})==1 else{throw HostError.invalid("batch plan rejected")}
          }
          guard let t=sum.lastRenderTime,t.isSampleTimeValid,t.sampleTime>=0 else{throw HostError.invalid("native clock unavailable")}
          let countFrames=countIn ? UInt64((48000*60*4/bpm).rounded()) : 0
          let lead:UInt64=2048+countFrames
          let start=sc_batch_commit(UInt64(t.sampleTime),lead)
          guard start>0 else{throw HostError.invalid("batch commit rejected")}
          if autoPlay{globalTimeline?.origin=start}
          emit(["ok":true,"frame":start,"armedFrame":start-lead,"countInFrames":countFrames,"rate":48000,"tracks":plans.map{$0.track}]);return
         }catch{sc_batch_abort();throw error}
       }
       if op=="transport_clock"{
         guard let t=sum.lastRenderTime,t.isSampleTimeValid,t.sampleTime>=0 else{throw HostError.invalid("native clock unavailable")}
         var pair:[String:Any]=["ok":true,"frame":t.sampleTime,"rate":t.sampleRate,"clockEpoch":outputClockEpoch,"hostTimeValid":t.isHostTimeValid]
         if t.isHostTimeValid{pair["hostTicks"]=String(t.hostTime)}
         emit(pair);return
       }
       if op=="transport_stats"{
         var tracks=[[String:Any]]();for i in 0..<12{var v=[UInt64](repeating:0,count:5);sc_stats(Int32(i),&v);tracks.append(["count":v[0],"first":v[1],"last":v[2],"epoch":v[3],"dropped":v[4],"midiErrors":sc_midi_errors(Int32(i))])}
         emit(["ok":true,"tracks":tracks]);return
       }

       if op=="shutdown"{telemetryTimer.cancel();automationTimer.cancel();for h in hosts.values{h.shutdown()};for pair in pairs.values{for h in pair{h.shutdown()}};engine.stop();emit(["ok":true]);exit(0)}
       guard let track=d["track"] as? Int,(0..<12).contains(track) else{throw HostError.invalid("track")}
       if ["proof_voice_status","proof_voice_prepare","proof_voice_cancel","voice_status","voice_prepare","voice_cancel"].contains(op) {
         guard let pair=pairs[track] else{throw HostError.invalid("Live voice selection unavailable on this lane")}
         if op.hasSuffix("status"){emit(voiceInfo(track));return}
         try cancelVoice(track)
         if op.hasSuffix("cancel"){emit(voiceInfo(track));return}
         let serial=try num("serial"),index=try num("index")
         guard serial>=1,serial<=9007199254740991,serial.rounded()==serial,index>=0,index<Double(surgeNames.count),index.rounded()==index else{throw HostError.invalid("Voice selection")}
         let v=voiceStatus(track),live=pair[Int(v[2])],slot=1-Int(v[2]),candidate=pair[slot]
         // A previous tail is left ringing until this standby is needed again.
         // Fade it before recycling; the active instrument isn't touched.
         candidate.master(0,true);RunLoop.current.run(until:Date(timeIntervalSinceNow:0.026));candidate.shutdown()
         try candidate.configure(Int(index))
         if let patch=d["patch"] as? [String:Any],!patch.isEmpty{try candidate.parameters(patch)}
         candidate.lane.pan=live.lane.pan;candidate.master(live.level,live.muted)
         guard sc_queue_voice(Int32(track),UInt64(serial),Int32(slot))==1 else{candidate.shutdown();throw HostError.invalid("Playback stopped before voice was ready")}
         pendingVoice[track]=UInt64(serial);var info=voiceInfo(track);info["queued"]=UInt64(serial);emit(info);return
       }
       if op=="transport_stop"{
         let raw=try num("epoch");guard raw>=1,raw<=9_007_199_254_740_991,raw.rounded()==raw else{throw HostError.invalid("epoch")}
         sc_stop(Int32(track),UInt64(raw));pendingVoice.removeValue(forKey:track);emit(["ok":true]);return
       }
       if op=="transport_live"{
         let epoch=try num("epoch"),serial=try num("serial"),mode=try num("mode"),note=try num("note"),vel=try num("velocity"),gate=try num("gateFrames"),interval=try num("intervalFrames")
         guard epoch>=1,epoch<=9_007_199_254_740_991,epoch.rounded()==epoch,serial>=1,serial<=9_007_199_254_740_991,serial.rounded()==serial,mode>=0,mode<=3,mode.rounded()==mode,note>=0,note<=127,note.rounded()==note,vel>=0,vel<=127,vel.rounded()==vel,gate>=0,gate<=1048575,gate.rounded()==gate,interval>=0,interval<=1048575,interval.rounded()==interval,sc_live(Int32(track),UInt64(epoch),UInt64(serial),Int32(mode),Int32(note),Int32(vel),UInt32(gate),UInt32(interval))==1 else{throw HostError.invalid("live command")}
         emit(["ok":true]);return
       }
       if op=="transport_plan"{
         let raw=try num("epoch"),start=try num("startFrame"),len=try num("length"),bpm=try num("bpm")
         guard raw>=1,raw<=9_007_199_254_740_991,raw.rounded()==raw,start>=0,start<=9_007_199_254_740_991,start.rounded()==start,len>=1,len<=256,len.rounded()==len,let events=d["events"] as? [[String:Any]],events.count<=8192 else{throw HostError.invalid("transport plan")}
         var native=[SCEvent]();native.reserveCapacity(events.count)
         for e in events{
          guard let st=e["step"] as? Double,let kind=e["op"] as? String else{throw HostError.invalid("event")}
          let typ:Int32
          switch kind{case "off":typ=0;case "hold":typ=1;case "pulse":typ=2;default:throw HostError.invalid("event op")}
          let note=e["note"] as? Int ?? 0,vel=e["velocity"] as? Int ?? 0
          guard (0..<128).contains(note),(0..<128).contains(vel) else{throw HostError.invalid("event note")}
          native.append(SCEvent(step:st,op:typ,note:Int32(note),velocity:Int32(vel),gateSteps:e["gateSteps"] as? Double ?? 0,intervalSteps:e["intervalSteps"] as? Double ?? 0))
         }
         let phase=d["initialPhase"] as? Double ?? 0
         guard native.withUnsafeBufferPointer({sc_submit_phase(Int32(track),UInt64(raw),UInt64(start),bpm,Int32(len),phase,$0.baseAddress,Int32($0.count))})==1 else{throw HostError.invalid("plan rejected")}
         emit(["ok":true,"epoch":UInt64(raw)]);return
       }

       if op.hasPrefix("internal_"){
         guard let n=internals[track] else{throw HostError.invalid("inactive Internal track")}
         var accepted:Int32=1
         switch op{
         case "internal_preset":accepted=pi_preset(Int32(track),Int32(try num("index")))
         case "internal_note":accepted=pi_note(Int32(track),Int32(try midi("note")),Float(try num("volume")))
         case "internal_pulse":accepted=pi_pulse(Int32(track),Int32(try midi("note")),Float(try num("volume")),Float(try num("gate")),Float(try num("interval")))
         case "internal_off":accepted=pi_off(Int32(track))
         case "internal_master":if autoLanes==nil{n.volume(Float(try num("level")),d["muted"] as? Bool ?? true)}
         case "internal_pan":if autoLanes==nil{n.lane.pan=Float(max(-1,min(1,try num("value"))))}
         case "internal_tone":
           guard let v=d["values"] as? [String:Double],let a=v["attack"],let dec=v["decay"],let su=v["sustain"],let re=v["release"],let c=v["cutoff"],let q=v["resonance"],let g=v["gain"] else{throw HostError.invalid("internal tone")}
           accepted=pi_tone(Int32(track),PITone(attack:a,decay:dec,sustain:su,release:re,cutoff:c,resonance:q,gain:g))
         default:throw HostError.invalid(op)
         }
         guard accepted==1 else{throw HostError.invalid("Internal queue full or invalid command")}
         emit(["ok":true]);return
       }
       if op=="start" {
          guard let h=activeHost(track) else{throw HostError.invalid("Track is not assigned to an AU")}
          h.shutdown();emit(ready(h));return
       }
       guard let h=activeHost(track) else{throw HostError.invalid("inactive track")}
       switch op {
          case "stop":try cancelVoice(track);for item in pairs[track] ?? [h]{item.shutdown()}
          case "master":let level=Float(try num("level")),muted=d["muted"] as? Bool ?? true;if autoLanes==nil{for item in pairs[track] ?? [h]{item.master(level,muted)}}
          case "pan":let value=Float(max(-1,min(1,try num("value"))));if autoLanes==nil{for item in pairs[track] ?? [h]{item.lane.pan=value}}
          case "cutoff":h.cutoff(Float(try num("value")))
          case "parameters":guard let v=d["values"] as? [String:Any] else{throw HostError.invalid("parameters")};if let expected=d["expectedVoice"] as? Int,expected != h.voice{break};try h.parameters(v)
          case "note":h.note(try midi("note"),try midi("velocity"))
          case "pulse":h.pulse(try midi("note"),try midi("velocity"),try num("seconds"))
          case "off":h.off()
          case "panic":for item in pairs[track] ?? [h]{item.panic()}
          case "preset":let i=try num("index");guard i>=0 && i<Double(h.plugin=="dexed" ? h.dexedPresets().count : surgeNames.count) && i.rounded()==i else{throw HostError.invalid("index")};try h.configure(Int(i))
          default:throw HostError.invalid(op)
       }
       emit(["ok":true,"voice":h.voice])
      }catch{emit(["ok":false,"error":String(describing:error)])}
    }
   }
   DispatchQueue.main.async {for h in hosts.values{h.shutdown()};for pair in pairs.values{for h in pair{h.shutdown()}};engine.stop();exit(0)}
 }
 RunLoop.main.run()
}catch{emit(["ok":false,"error":String(describing:error)]);exit(1)}
