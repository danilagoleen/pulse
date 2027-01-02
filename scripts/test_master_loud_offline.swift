// Compile with src-tauri/surge-host/master_loud.swift, then run. This
// uses AVAudioEngine offline manual rendering ONLY; no sound device or music.
import AVFoundation
import AudioToolbox

@main struct MasterLoudOfflineTest {
    static func render(amplitude:Float, loud:Bool?)->(rms:Double,peak:Float) {
        let e=AVAudioEngine(),player=AVAudioPlayerNode(),sum=AVAudioMixerNode()
        let fmt=AVAudioFormat(standardFormatWithSampleRate:48000,channels:2)!
        let limiter=AVAudioUnitEffect(audioComponentDescription:AudioComponentDescription(componentType:kAudioUnitType_Effect,componentSubType:kAudioUnitSubType_PeakLimiter,componentManufacturer:kAudioUnitManufacturer_Apple,componentFlags:0,componentFlagsMask:0))
        e.attach(player);e.attach(sum);e.attach(limiter);e.connect(player,to:sum,format:fmt)
        var bus:MasterLoud?
        if let enabled=loud{
            let effect=try! MasterLoud();bus=effect;let meter=AVAudioMixerNode()
            e.attach(effect.effect);e.attach(meter)
            e.connect(sum,to:effect.effect,format:fmt);e.connect(effect.effect,to:meter,format:fmt)
            e.connect(meter,to:limiter,format:fmt);try! effect.setEnabled(enabled,immediate:true)
        }else{e.connect(sum,to:limiter,format:fmt)}
        e.connect(limiter,to:e.mainMixerNode,format:fmt)
        try! e.enableManualRenderingMode(.offline,format:fmt,maximumFrameCount:512)
        let source=AVAudioPCMBuffer(pcmFormat:fmt,frameCapacity:48000)!
        source.frameLength=48000
        for c in 0..<2{for i in 0..<48000{source.floatChannelData![c][i]=amplitude*Float(sin(Double(i)*440*2*Double.pi/48000))}}
        player.scheduleBuffer(source)
        try! e.start();player.play()
        let out=AVAudioPCMBuffer(pcmFormat:fmt,frameCapacity:512)!
        var total=0,energy=0.0,peak:Float=0,count=0
        while total<48000{
            let n=AVAudioFrameCount(min(512,48000-total))
            let status=try! e.renderOffline(n,to:out)
            precondition(status == .success,"offline render incomplete")
            for ch in 0..<2{
                for i in 0..<Int(out.frameLength){
                    let x=out.floatChannelData![ch][i];precondition(x.isFinite)
                    peak=max(peak,abs(x))
                    if total+i>=24000{energy+=Double(x*x);count+=1}
                }
            }
            total+=Int(out.frameLength)
        }
        player.stop();e.stop();withExtendedLifetime(bus){}
        return (sqrt(energy/Double(count)),peak)
    }
    // Same already-running graph on both sides of the switch, with the
    // production asynchronous ramp; catches cached AUParameter false success.
    static func runtimeSwitch()throws{
        let e=AVAudioEngine(),p=AVAudioPlayerNode(),sum=AVAudioMixerNode(),meter=AVAudioMixerNode()
        let fmt=AVAudioFormat(standardFormatWithSampleRate:48000,channels:2)!
        let loud=try MasterLoud()
        let limiter=AVAudioUnitEffect(audioComponentDescription:AudioComponentDescription(componentType:kAudioUnitType_Effect,componentSubType:kAudioUnitSubType_PeakLimiter,componentManufacturer:kAudioUnitManufacturer_Apple,componentFlags:0,componentFlagsMask:0))
        for n in [p as AVAudioNode,sum,loud.effect,meter,limiter]{e.attach(n)}
        e.connect(p,to:sum,format:fmt);e.connect(sum,to:loud.effect,format:fmt);e.connect(loud.effect,to:meter,format:fmt);e.connect(meter,to:limiter,format:fmt);e.connect(limiter,to:e.mainMixerNode,format:fmt)
        try e.enableManualRenderingMode(.offline,format:fmt,maximumFrameCount:512)
        let source=AVAudioPCMBuffer(pcmFormat:fmt,frameCapacity:48000)!;source.frameLength=48000
        for ch in 0..<2{for i in 0..<48000{source.floatChannelData![ch][i]=0.02*Float(sin(Double(i)*440*2*Double.pi/48000))}}
        p.scheduleBuffer(source,at:nil,options:.loops);try e.start();p.play()
        let out=AVAudioPCMBuffer(pcmFormat:fmt,frameCapacity:512)!
        func measure()->Double{
            var total=0.0,count=0
            for block in 0..<48{
                precondition(try! e.renderOffline(512,to:out) == .success)
                RunLoop.current.run(until:Date(timeIntervalSinceNow:0.010))
                if block>=24{for ch in 0..<2{for i in 0..<Int(out.frameLength){let x=Double(out.floatChannelData![ch][i]);total+=x*x;count+=1}}}
            }
            return sqrt(total/Double(count))
        }
        let off=measure()
        try loud.setEnabled(true);let on=measure();let actual=try loud.actualGain()
        try loud.setEnabled(false);let off2=measure();let zero=try loud.actualGain()
        p.stop();e.stop()
        let boost=20*log10(on/off),reset=20*log10(off2/off)
        print("Running toggle real audio gain dB",boost,"reset dB",reset,"actual AU gains",actual,zero)
        precondition(abs(boost-12)<0.4 && abs(reset)<0.1 && abs(actual-12)<0.01 && abs(zero)<0.01 && loud.effect.bypass)
    }
    static func main() throws{
        let old=render(amplitude:0.02,loud:nil)
        let off=render(amplitude:0.02,loud:false)
        let on=render(amplitude:0.02,loud:true)
        let high=render(amplitude:0.8,loud:true)
        let diff=20*log10(off.rms/old.rms),boost=20*log10(on.rms/off.rms)
        print("Old/off RMS dB difference",diff,"LOUD quiet gain dB",boost,"peak",on.peak,"high peak",high.peak)
        precondition(abs(diff)<0.2,"bypass changed baseline")
        precondition(abs(boost-12)<0.6,"quiet gain not +12 dB")
        precondition(high.peak<=1.02,"final limiter failed")
        let bus=try MasterLoud();precondition(bus.effect.bypass && !bus.enabled)
        try bus.setEnabled(true);RunLoop.current.run(until:Date(timeIntervalSinceNow:0.18));precondition(!bus.effect.bypass)
        let maxGain=try bus.actualGain();precondition(abs(maxGain-12)<0.01)
        try bus.setEnabled(false);RunLoop.current.run(until:Date(timeIntervalSinceNow:0.18));let resetGain=try bus.actualGain();precondition(bus.effect.bypass && abs(resetGain)<0.01)
        try runtimeSwitch()
        print("PASS: real Apple Dynamics Processor running toggle, dry bypass, +12 dB quiet makeup, final peak limiter.")
    }
}
