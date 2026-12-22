/* A small music box. Every name is turned into its own melody. */
'use strict';
const CHORDS = [[50,57,64],[47,54,62],[43,50,59],[45,52,59]];
// D major pentatonic. Any order of these notes sits well over the four chords.
const SCALE = [66,69,71,74,76,78,81,83,86];
const BAR = 3.4;

function melody(name) {
  const letters = [...name.normalize('NFD').toLowerCase()].filter(c=>/[\p{L}\p{N}]/u.test(c));
  return (letters.length ? letters : [...'guilia']).map((c,i) => ({
    midi:SCALE[(c.codePointAt(0)*5+i*2)%SCALE.length],
    long:/[aeiouy]/.test(c),
  }));
}

class MusicBox {
  constructor() { this.on = false; this.step = 0; this.name = ''; this.graphs = []; }

  // One set of outputs: speakers, a film soundtrack or a saved file.
  graph(ctx, out, level) {
    const master = ctx.createGain(), echo = ctx.createDelay(), tail = ctx.createGain();
    master.gain.value = level;
    echo.delayTime.value = .57;
    tail.gain.value = .23;
    master.connect(out);
    echo.connect(tail);
    tail.connect(master);
    tail.connect(echo);
    return {ctx,master,echo};
  }

  start() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.speakers = this.graph(this.ctx,this.ctx.destination,0);
      this.graphs.push(this.speakers);
    }
    return this.ctx.resume();
  }

  note({ctx,master,echo}, midi, at, level = .053, length = 3.5) {
    const hz = 440*2**((midi-69)/12);
    for (const [ratio,amp,fade] of [[1,1,1],[2,.21,.51],[3.004,.055,.24]]) {
      const oscillator = ctx.createOscillator(), volume = ctx.createGain();
      oscillator.frequency.value = hz*ratio;
      volume.gain.setValueAtTime(.00001,at);
      volume.gain.exponentialRampToValueAtTime(amp*level,at+.035);
      volume.gain.exponentialRampToValueAtTime(.00001,at+length*fade);
      oscillator.connect(volume);
      volume.connect(master);
      volume.connect(echo);
      oscillator.start(at);
      oscillator.stop(at+length*fade+.05);
    }
  }

  bar(graph, step, at) {
    const chord = CHORDS[step%4], tune = melody(this.name);
    this.note(graph,chord[0],at,.066,5.7);
    this.note(graph,chord[1],at+.13,.032,3.8);
    this.note(graph,chord[2],at+.55,.028,3.8);
    // Long names carry on into the next bar.
    const bars = Math.ceil(tune.length/6), part = tune.slice(step%bars*6,step%bars*6+6);
    const beats = part.reduce((n,t)=>n+(t.long?1.5:1),0), beat = Math.min(.46,(BAR-.5)/beats);
    let time = at+.3;
    for (const {midi,long} of part) {
      this.note(graph,midi,time,long?.05:.041,long?4:3.2);
      time += beat*(long?1.5:1);
    }
  }

  tick() {
    if (document.hidden) return;
    const at = this.ctx.currentTime+.05;
    for (const graph of this.graphs) this.bar(graph,this.step,at);
    this.step++;
  }

  async toggle() {
    await this.start();
    this.on = !this.on;
    this.speakers.master.gain.setTargetAtTime(this.on?.78:0,this.ctx.currentTime,.07);
    clearInterval(this.clock);
    if (this.on) {this.tick(); this.clock = setInterval(()=>this.tick(),BAR*1000);}
    return this.on;
  }

  touch(x) {
    if (this.on) this.note(this.speakers,[69,73,74,76,81,85,86][Math.min(6,Math.max(0,Math.floor(x*7)))],this.ctx.currentTime,.048,2.4);
  }

  sparkle() {
    if (this.on) [62,69,74,78,81].forEach((note,i)=>this.note(this.speakers,note,this.ctx.currentTime+i*.11));
  }

  thump() {
    if (!this.on) return;
    for (const [delay,level] of [[.02,.5],[.24,.3]]) {
      const at = this.ctx.currentTime+delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.setValueAtTime(72,at);
      o.frequency.exponentialRampToValueAtTime(38,at+.13);
      g.gain.setValueAtTime(.0001,at);
      g.gain.exponentialRampToValueAtTime(level,at+.012);
      g.gain.exponentialRampToValueAtTime(.0001,at+.2);
      o.connect(g);
      g.connect(this.speakers.master);
      o.start(at);
      o.stop(at+.22);
    }
  }

  async play(url) {
    await this.start();
    const data = await (await fetch(url)).arrayBuffer();
    const source = this.ctx.createBufferSource();
    source.buffer = await this.ctx.decodeAudioData(data);
    source.connect(this.ctx.destination);
    source.start();
  }

  async preview() {
    await this.start();
    const graph = this.graph(this.ctx,this.ctx.destination,.85);
    this.bar(graph,0,this.ctx.currentTime+.05);
  }

  async ringtone() {
    const rate = 44100, seconds = BAR*4+4, ctx = new OfflineAudioContext(1,Math.round(rate*seconds),rate);
    const graph = this.graph(ctx,ctx.destination,2.6);
    for (let i=0;i<4;i++) this.bar(graph,i,.05+i*BAR);
    return wave((await ctx.startRendering()).getChannelData(0),rate);
  }
}

function wave(samples, rate) {
  const view = new DataView(new ArrayBuffer(44+samples.length*2));
  const word = (at,text) => [...text].forEach((c,i)=>view.setUint8(at+i,c.charCodeAt(0)));
  word(0,'RIFF'); view.setUint32(4,36+samples.length*2,true); word(8,'WAVEfmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  word(36,'data'); view.setUint32(40,samples.length*2,true);
  samples.forEach((s,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,s))*32767,true));
  return new Blob([view],{type:'audio/wav'});
}
