import AVFoundation
import AudioToolbox

/// Optional session-only master loudness. No changes to per-lane mix/automation
/// or saved projects. The caller MUST retain the final limiter downstream.
final class MasterLoud {
    static let makeupDb: AUValue = 12
    let effect: AVAudioUnitEffect
    private(set) var enabled = false
    private(set) var ramping = false
    private var generation = 0
    private var rampError: String? = nil
    enum SetupError: Error { case parameter(AUParameterAddress), raw(OSStatus), readback(AUValue,AUValue) }

    init() throws {
        let unit=AVAudioUnitEffect(audioComponentDescription:AudioComponentDescription(
            componentType:kAudioUnitType_Effect,componentSubType:kAudioUnitSubType_DynamicsProcessor,
            componentManufacturer:kAudioUnitManufacturer_Apple,componentFlags:0,componentFlagsMask:0))
        func checked(_ id:AudioUnitParameterID,_ value:AUValue)throws{
            guard let p=unit.auAudioUnit.parameterTree?.parameter(withAddress:AUParameterAddress(id)),
                  p.minValue<=value,value<=p.maxValue else{throw SetupError.parameter(AUParameterAddress(id))}
            let code=AudioUnitSetParameter(unit.audioUnit,id,kAudioUnitScope_Global,0,value,0)
            guard code==noErr else{throw SetupError.raw(code)}
        }
        // Soft peak management; this AU uses Headroom, not a fixed ratio.
        try checked(kDynamicsProcessorParam_Threshold,-18)
        try checked(kDynamicsProcessorParam_HeadRoom,14)
        try checked(kDynamicsProcessorParam_ExpansionRatio,1)
        try checked(kDynamicsProcessorParam_ExpansionThreshold,-100)
        try checked(kDynamicsProcessorParam_AttackTime,0.015)
        try checked(kDynamicsProcessorParam_ReleaseTime,0.18)
        try checked(kDynamicsProcessorParam_OverallGain,0)
        effect=unit
        effect.bypass=true
    }

    // Apple v2 Dynamics AU's AUParameter.value is misleading after start:
    // writing it updates the tree but not the processing gain. Use the actual
    // AudioUnitSet/GetParameter path; verified on a continuously rendering graph.
    func actualGain()throws->AUValue{
        var value:AUValue=0
        let code=AudioUnitGetParameter(effect.audioUnit,kDynamicsProcessorParam_OverallGain,kAudioUnitScope_Global,0,&value)
        guard code==noErr else{throw SetupError.raw(code)}
        return value
    }
    private func writeGain(_ value:AUValue)throws{
        let safe=max(0,min(Self.makeupDb,value))
        let code=AudioUnitSetParameter(effect.audioUnit,kDynamicsProcessorParam_OverallGain,kAudioUnitScope_Global,0,safe,0)
        guard code==noErr else{throw SetupError.raw(code)}
        let actual=try actualGain()
        guard abs(actual-safe)<0.01 else{throw SetupError.readback(safe,actual)}
    }
    func status()throws->[String:Any]{
        return ["ok":true,"available":true,"enabled":enabled,"bypassed":effect.bypass,"ramping":ramping,
                "targetMakeupDb":enabled ? Self.makeupDb:0,"actualMakeupDb":try actualGain(),
                "error":rampError as Any? ?? NSNull()]
    }

    /// Ramp the deliberate boost over 120ms. Disabling ramps to unity before
    /// bypassing; generation protects rapid clicks from obsolete scheduled steps.
    /// immediate is used only in offline render tests.
    func setEnabled(_ value:Bool, immediate:Bool=false)throws{
        generation+=1;let g=generation
        let target:AUValue=value ? Self.makeupDb:0
        let from=try actualGain()
        if value{effect.bypass=false}
        rampError=nil
        do{
            // First processing-side update is verified before acknowledging.
            try writeGain(immediate ? target:from+(target-from)/12)
        }catch{
            enabled=false;ramping=false;effect.bypass=true;rampError=String(describing:error);throw error
        }
        enabled=value;ramping = !immediate
        if immediate{effect.bypass = !value;return}
        for i in 2...12{
            DispatchQueue.main.asyncAfter(deadline:.now()+Double(i)*0.010){[weak self] in
                guard let self=self,self.generation==g else{return}
                do{try self.writeGain(from+(target-from)*Float(i)/12)}
                catch{
                    self.generation+=1;self.enabled=false;self.ramping=false
                    self.rampError=String(describing:error);self.effect.bypass=true;return
                }
                if i==12{self.ramping=false;if !value{self.effect.bypass=true}}
            }
        }
    }
}
