// Original synthesized arcade sounds; no sampled ROM or commercial recording.
export class ArcadeSound {
  constructor(){this.context=null;this.enabled=true;this.volume=0.32;}
  async unlock(){if(!this.enabled)return;try{this.context??=new (window.AudioContext||window.webkitAudioContext)();if(this.context.state==='suspended')await this.context.resume();}catch{}}
  tone(freq,start,duration,type='square',volume=0.1,endFreq){
    if(!this.enabled||!this.context||this.context.state!=='running')return;
    const ctx=this.context,t=ctx.currentTime+start,osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,t);if(endFreq)osc.frequency.exponentialRampToValueAtTime(endFreq,t+duration);
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume*this.volume,t+0.004);gain.gain.exponentialRampToValueAtTime(0.0001,t+duration);
    osc.connect(gain);gain.connect(ctx.destination);osc.start(t);osc.stop(t+duration+0.02);osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  play(name){
    if(name==='coin'){this.tone(988,0,.11);this.tone(1976,.1,.28,'square',.09);}
    if(name==='button')this.tone(440,0,.055,'square',.08);
    if(name==='hold'){this.tone(880,0,.06);this.tone(1320,.05,.07);}
    if(name==='release')this.tone(660,0,.08,'square',.08,330);
    if(name==='card'){this.tone(160,0,.045,'sawtooth',.07,60);this.tone(1250,.035,.045,'square',.055);}
    if(name==='lose'){this.tone(220,0,.13,'triangle',.17);this.tone(165,.12,.25,'triangle',.17);}
    if(name==='win'||name==='jackpot'){
      const notes=name==='jackpot'?[523,659,784,1047,784,1047,1319,1568]:[523,659,784,1047,784,1047];
      notes.forEach((f,i)=>{this.tone(f,i*.11,.16,'square',.09);this.tone(f/2,i*.11,.14,'triangle',.12);});
    }
    if(name==='count')this.tone(1568,0,.035,'square',.045);
    if(name==='collect'){[784,1047,1319,1568].forEach((f,i)=>this.tone(f,i*.06,.12,'square',.08));}
    if(name==='double'){[392,523,659,784].forEach((f,i)=>this.tone(f,i*.09,.1,'square',.07));}
  }
}
