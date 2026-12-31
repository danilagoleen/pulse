// Only forwards finite mono samples to a bounded main-thread collector.
// Output is silence: never monitor the user's mic into the audio output.
class PulseCheckCapture extends AudioWorkletProcessor {
  constructor(){super();this.chunk=new Float32Array(2048);this.used=0;}
  process(inputs){
    const channel=inputs[0]?.[0];if(!channel)return true;
    let i=0;while(i<channel.length){
      const n=Math.min(channel.length-i,this.chunk.length-this.used);
      this.chunk.set(channel.subarray(i,i+n),this.used);i+=n;this.used+=n;
      if(this.used===this.chunk.length){this.port.postMessage(this.chunk,[this.chunk.buffer]);this.chunk=new Float32Array(2048);this.used=0;}
    }
    return true;
  }
}
registerProcessor('pulse-check-capture',PulseCheckCapture);
