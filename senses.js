/* Pulse, breath, voice, moonlight and film. Camera and microphone data never leave the page. */
'use strict';

/* The moon on a given evening, from the main terms of Meeus, Astronomical Algorithms, chapter 48. */
function moonOn(day) {
  const [y,m,d] = day.split('-').map(Number);
  const T = (new Date(y,m-1,d,21).getTime()/864e5+2440587.5-2451545)/36525;
  const wrap = a => (a%360+360)%360, sin = a => Math.sin(a*Math.PI/180);
  const D = wrap(297.8501921+445267.1114034*T), M = wrap(357.5291092+35999.0502909*T), N = wrap(134.9633964+477198.8675055*T);
  const turn = D+6.289*sin(N)-2.1*sin(M)+1.274*sin(2*D-N)+.658*sin(2*D)+.214*sin(2*N)+.11*sin(D);
  const angle = wrap(turn), lit = (1-Math.cos(angle*Math.PI/180))/2, waxing = angle < 180;
  const name = lit < .02 ? 'New moon' : lit > .98 ? 'Full moon' : Math.abs(lit-.5) < .06 ? (waxing ? 'First quarter' : 'Last quarter')
    : (waxing ? 'Waxing ' : 'Waning ')+(lit < .5 ? 'crescent' : 'gibbous');
  return {angle,lit,waxing,name};
}

// Seen from the northern half of the world: a growing moon is lit on its right.
function paintMoon({angle}) {
  const size = 520, canvas = surface(size), ctx = canvas.getContext('2d'), frame = ctx.createImageData(size,size), p = frame.data;
  const a = angle*Math.PI/180, sx = Math.sin(a), sz = -Math.cos(a);
  const seas = [[-.3,-.42,.3],[-.52,-.02,.3],[.22,-.4,.2],[.36,-.16,.2],[.66,-.3,.12],[.52,.12,.17],[-.24,.42,.2],[.05,-.02,.14],[-.55,.3,.17]];
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const x = (i+.5)/size*2-1, y = (j+.5)/size*2-1, r = x*x+y*y, o = (j*size+i)*4;
    if (r > .985) continue;
    const z = Math.sqrt(1-r), light = smooth((x*sx+z*sz)*2.6+.12);
    let sea = 0;
    for (const [u,v,w] of seas) sea = Math.max(sea,smooth(1.35-Math.hypot(x-u,y-v)/w+Math.sin(x*23+y*17)*.08));
    const tone = 1-.4*sea, glow = .62+.38*Math.min(1,z*1.6);
    p[o] = 40+light*(214*tone*glow);
    p[o+1] = 37+light*(198*tone*glow);
    p[o+2] = 70+light*(136*(1-.24*sea)*glow);
    p[o+3] = 255;
  }
  ctx.putImageData(frame,0,0);
  return canvas;
}

/* Blood under the skin dims the picture a little on every beat. Find how often that repeats. */
function readPulse(samples) {
  if (samples.length < 60) return null;
  const rate = 30, start = samples[0].t, length = Math.floor((samples[samples.length-1].t-start)*rate);
  if (length < rate*5) return null;
  const even = new Float64Array(length);
  for (let i=0,k=0;i<length;i++) {
    const t = start+i/rate;
    while (k<samples.length-2 && samples[k+1].t<t) k++;
    const a = samples[k], b = samples[k+1];
    even[i] = a.v+(b.v-a.v)*limit((t-a.t)/Math.max(.001,b.t-a.t));
  }
  const mean = (data,i,r) => {let s=0,n=0; for (let j=Math.max(0,i-r);j<=Math.min(length-1,i+r);j++) {s+=data[j]; n++;} return s/n;};
  const wave = even.map((_,i)=>mean(even,i,2)-mean(even,i,18));
  const match = lag => {let s=0,a=0,b=0; for (let i=0;i+lag<length;i++) {s+=wave[i]*wave[i+lag]; a+=wave[i]**2; b+=wave[i+lag]**2;} return s/Math.sqrt(a*b||1);};
  const first = Math.floor(rate*60/170), last = Math.ceil(rate*60/42), scores = [];
  for (let lag=first-1;lag<=last+1;lag++) scores[lag] = match(lag);
  const peaks = [];
  for (let lag=first;lag<=last;lag++) if (scores[lag]>scores[lag-1] && scores[lag]>=scores[lag+1]) peaks.push(lag);
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map(l=>scores[l]));
  // Two beats repeat as reliably as one, so take the shortest strong match.
  const lag = peaks.find(l=>scores[l]>top*.86);
  const [a,b,c] = [scores[lag-1],scores[lag],scores[lag+1]], exact = lag+(a-c)/(2*(a-2*b+c)||1);
  return top < .42 ? null : {bpm:Math.round(rate*60/exact),sure:top};
}

class PulseCamera {
  async start(video, onSample) {
    this.stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'environment',width:{ideal:320},height:{ideal:240},frameRate:{ideal:30}}});
    video.srcObject = this.stream;
    await video.play();
    const track = this.stream.getVideoTracks()[0];
    // The torch shines through the fingertip on phones that allow it.
    if (track.getCapabilities?.().torch) await track.applyConstraints({advanced:[{torch:true}]}).catch(()=>{});
    const small = surface(24,18), ctx = small.getContext('2d',{willReadFrequently:true});
    let last = -1;
    const read = now => {
      if (!this.stream) return;
      this.request = requestAnimationFrame(read);
      if (video.currentTime === last) return;
      last = video.currentTime;
      ctx.drawImage(video,0,0,24,18);
      const p = ctx.getImageData(0,0,24,18).data;
      let r=0,g=0,b=0;
      for (let i=0;i<p.length;i+=4) {r+=p[i]; g+=p[i+1]; b+=p[i+2];}
      const n = p.length/4;
      r/=n; g/=n; b/=n;
      onSample({t:now/1000,v:r>250 ? g : r+g*.4,covered:r>55 && r>g*1.6 && r>b*1.5});
    };
    this.request = requestAnimationFrame(read);
  }
  stop() {
    cancelAnimationFrame(this.request);
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
  }
}

/* A breath on the microphone is far louder than talking nearby. */
class Breath {
  async start(ctx, onBreath) {
    this.stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    const source = ctx.createMediaStreamSource(this.stream), analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    this.source = source;
    const data = new Float32Array(1024);
    let quiet = .012, held = 0, last = performance.now();
    this.clock = setInterval(()=>{
      const now = performance.now(), dt = (now-last)/1000;
      last = now;
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v*v;
      const level = Math.sqrt(sum/data.length), gate = Math.max(.07,quiet*3.5);
      if (level < gate) {quiet += (level-quiet)*.04; held = Math.max(0,held-dt*2);}
      else held += dt;
      onBreath(held > .12 ? limit((level-gate)*3.4+.45,0,1.25) : 0);
    },50);
  }
  stop() {
    clearInterval(this.clock);
    this.source?.disconnect();
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
  }
}

/* Four seconds of speech, kept as loudness for the flower and as a small recording for the card. */
class VoiceNote {
  async record(ctx, seconds, onLevel) {
    this.stream = await navigator.mediaDevices.getUserMedia({audio:true});
    try {
      const source = ctx.createMediaStreamSource(this.stream), analyser = ctx.createAnalyser(), data = new Float32Array(1024);
      analyser.fftSize = 1024;
      source.connect(analyser);
      const recorder = new MediaRecorder(this.stream), parts = [];
      recorder.ondataavailable = e => parts.push(e.data);
      const ended = new Promise(resolve=>{recorder.onstop = resolve;});
      recorder.start();
      const began = performance.now();
      await new Promise(resolve=>{
        const clock = setInterval(()=>{
          const t = (performance.now()-began)/1000;
          analyser.getFloatTimeDomainData(data);
          onLevel(Math.sqrt(data.reduce((s,v)=>s+v*v,0)/data.length),t/seconds);
          if (t >= seconds || !this.stream) {clearInterval(clock); resolve();}
        },50);
      });
      if (recorder.state !== 'inactive') recorder.stop();
      await ended;
      source.disconnect();
      if (!this.stream) return null;
      const audio = await ctx.decodeAudioData(await new Blob(parts,{type:recorder.mimeType}).arrayBuffer());
      return shapeVoice(audio.getChannelData(0),audio.sampleRate);
    } finally { this.stop(); }
  }
  stop() {
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
  }
}

function shapeVoice(samples, rate) {
  const size = Math.round(rate*.03), loud = [];
  for (let i=0;i+size<=samples.length;i+=size) {
    let s = 0;
    for (let j=i;j<i+size;j++) s += samples[j]**2;
    loud.push(Math.sqrt(s/size));
  }
  const top = Math.max(...loud);
  if (!(top > .006)) return null;
  const first = Math.max(0,loud.findIndex(v=>v>top*.1)-3), last = loud.length-1-[...loud].reverse().findIndex(v=>v>top*.1)+4;
  const part = loud.slice(first,last), count = 72;
  const levels = Array.from({length:count},(_,i)=>{
    const a = Math.floor(i/count*part.length), b = Math.max(a+1,Math.floor((i+1)/count*part.length));
    return (Math.max(...part.slice(a,b))/top)**.65;
  });
  // 8 kHz is plenty for a voice and keeps the saved card small.
  const clip = samples.subarray(first*size,last*size), step = rate/8000, small = new Float32Array(Math.floor(clip.length/step));
  for (let i=0;i<small.length;i++) {
    const from = Math.floor(i*step), to = Math.max(from+1,Math.floor((i+1)*step));
    let s = 0;
    for (let j=from;j<to;j++) s += clip[j];
    small[i] = s/(to-from)*Math.min(8,.9/top/2.2);
  }
  return {levels,seconds:Math.max(1,Math.round(clip.length/rate*10)/10),sound:wave(small,8000)};
}

const FILM_TYPES = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm'];
const canFilm = () => Boolean(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && FILM_TYPES.some(t=>MediaRecorder.isTypeSupported(t)));
function film(stream) {
  const type = FILM_TYPES.find(t=>MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:7e6}), parts = [];
  recorder.ondataavailable = e => {if (e.data.size) parts.push(e.data);};
  const done = new Promise((resolve,reject)=>{
    recorder.onstop = () => resolve(new Blob(parts,{type:type.split(';')[0]}));
    recorder.onerror = e => reject(e.error);
  });
  recorder.start(1000);
  return {finish() {if (recorder.state !== 'inactive') recorder.stop(); return done;},extension:type.includes('mp4') ? 'mp4' : 'webm'};
}
