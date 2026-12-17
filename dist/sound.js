// Original synthesized arcade sounds; no sampled ROM or commercial recording.
export class ArcadeSound {
  constructor(){this.context=null;this.enabled=true;this.musicEnabled=true;this.volume=0.32;this.musicTimer=null;this.musicVoices=new Set();this.musicStep=0;this.musicStatus='waiting';this.onMusicState=()=>{};}
  async unlock(){if(!this.enabled&&!this.musicEnabled)return;try{if(!this.context){this.context=new (window.AudioContext||window.webkitAudioContext)();this.context.onstatechange=()=>this.syncMusic();}if(this.context.state==='suspended')await this.context.resume();this.syncMusic();}catch{this.setMusicStatus('waiting');}}
  setMusicStatus(status){if(this.musicStatus!==status){this.musicStatus=status;this.onMusicState(status);}}
  stopMusic(status='paused'){
    if(this.musicTimer!==null)clearInterval(this.musicTimer);this.musicTimer=null;
    for(const osc of this.musicVoices){try{osc.stop();}catch{}}
    this.musicVoices.clear();this.setMusicStatus(status);
  }
  syncMusic(){
    if(!this.musicEnabled){this.stopMusic('off');return;}
    if(document.hidden){this.stopMusic('paused');return;}
    if(!this.context||this.context.state!=='running'){this.stopMusic('waiting');return;}
    if(this.musicTimer!==null)return;
    this.musicNext=this.context.currentTime+.04;
    const schedule=()=>{
      if(!this.musicEnabled||document.hidden||this.context.state!=='running'){this.syncMusic();return;}
      const now=this.context.currentTime;
      if(this.musicNext<now-.2)this.musicNext=now+.04;
      while(this.musicNext<now+.18){this.musicBeat(this.musicStep++%128,this.musicNext);this.musicNext+=.15;}
    };
    schedule();this.musicTimer=setInterval(schedule,80);this.setMusicStatus('playing');
  }
  musicNote(midi,time,duration,type,volume){
    if(!this.musicEnabled||!this.context||this.context.state!=='running')return;
    const ctx=this.context,osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=type;osc.frequency.setValueAtTime(440*2**((midi-69)/12),time);
    gain.gain.setValueAtTime(0,time);gain.gain.linearRampToValueAtTime(volume*this.volume,time+.012);gain.gain.exponentialRampToValueAtTime(.00001,time+duration);
    osc.connect(gain);gain.connect(ctx.destination);this.musicVoices.add(osc);
    osc.onended=()=>{this.musicVoices.delete(osc);osc.disconnect();gain.disconnect();};osc.start(time);osc.stop(time+duration+.025);
  }
  musicBeat(step,time){
    // Original 100-BPM chiptune: soft bass, broken chords and a sparse lead.
    const chords=[[45,57,60,64],[41,53,57,60],[38,50,53,57],[40,52,56,59]];
    const leads=[[76,72,71,69,72,76,79,76],[72,69,65,69,72,76,74,72],[74,69,65,62,65,69,72,74],[71,68,64,68,71,74,76,68]];
    const bar=Math.floor(step/16),beat=step%16,chord=chords[bar%4];
    if(beat%4===0)this.musicNote(chord[0]+(beat===8?12:0),time,.25,'triangle',.075);
    if(beat%2===0)this.musicNote(chord[1+(beat/2)%3],time,.13,'triangle',.035);
    if(beat%2===0&&!(bar>=4&&beat===14))this.musicNote(leads[bar%4][beat/2]+(bar>=4?-12:0),time,.22,'square',.018);
  }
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
