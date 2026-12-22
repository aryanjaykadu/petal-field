const $ = id => document.getElementById(id);
const standard = {
  settings:{density:65,size:100,wind:34,pace:10,trim:true,single:true},
  look:{mode:'name',name:'GUILIA',mood:'rose'},
  note:{title:'For you, always.',words:'',author:'',ask:true,petals:[
    'You make ordinary days feel rare.',
    'Your laugh is my favorite sound.',
    'I look for you in every room.',
    'Everything is better when I tell you about it.',
    'I would choose you again. Every time.',
  ]},
  extra:{bpm:0,secret:'',kiss:false,opens:'',since:0,moon:'',voice:null,strokes:[]},
};
const sliders = ['density','size','wind','pace'];
const touch = matchMedia('(pointer:coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const body = document.body;

// A gift arrives inside a saved card or inside the link itself.
const packed = location.hash.startsWith('#g=') ? location.hash.slice(3) : '';
let brokenLink = false;
const gift = $('keepsake') ? JSON.parse($('keepsake').textContent)
  : packed ? await unpackGift(packed,standard).catch(()=>{brokenLink = true; return null;}) : null;
body.classList.add(gift ? 'recipient' : 'maker');
window.addEventListener('hashchange',()=>location.reload());

// The note and look are remembered on this device. Photos and recordings never are.
const memory = {
  read() { try { return JSON.parse(localStorage.getItem('guilia')) || {}; } catch { return {}; } },
  write() {
    if (gift) return;
    const mode = look.mode === 'photo' ? 'name' : look.mode;
    try { localStorage.setItem('guilia',JSON.stringify({note,settings,extra,look:{...look,mode}})); } catch { /* private window */ }
  },
};
const saved = gift || memory.read();
const settings = {...standard.settings,...saved.settings};
const look = {...standard.look,...saved.look};
const extra = {...standard.extra,strokes:[],...saved.extra};
if (!Object.hasOwn(MOODS,look.mood)) look.mood = 'rose';
let note = {...standard.note,...saved.note};
let photo = null, scene, rose, timer, loads = 0, isPreview = false;
let voiceSound = gift?.voiceSound || null;

function say(text) {
  clearTimeout(timer);
  $('status').textContent = text;
  $('status').classList.add('show');
  timer = setTimeout(() => $('status').classList.remove('show'),4200);
}
function imageFrom(url) {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}
const dayFrom = text => {const [y,m,d] = text.split('-').map(Number); return new Date(y,m-1,d);};
const dayText = (text,options) => dayFrom(text).toLocaleDateString(undefined,options || {day:'numeric',month:'long',year:'numeric'});

/* Titles and hints */
function hints() {
  const press = touch ? 'Tap' : 'Click';
  let first = look.mode === 'rose' ? 'Drag to turn' : touch ? 'Drag to scatter' : 'Move to scatter';
  let second = look.mode === 'photo' ? 'Hold to reveal' : note.petals.length ? press + ' for a petal note' : press + ' to bloom';
  if (look.mode === 'moon' && extra.moon) {
    const moon = moonOn(extra.moon);
    first = dayText(extra.moon);
    second = moon.name + ', ' + Math.round(moon.lit*100) + '% lit';
  }
  if (extra.bpm) second = 'Beating at ' + extra.bpm + ', like my heart';
  if (extra.secret) {
    first = scene?.unveiled ? 'Rebloom to hide it again' : 'Blow or swipe hard to look underneath';
    second = '';
  }
  $('gesture').textContent = first;
  $('tap').textContent = second;
  $('tap').hidden = document.querySelector('.dot').hidden = !second;
}
function writeTitle(title) {
  const split = title.lastIndexOf(' ') + 1;
  const emphasis = document.createElement('em');
  emphasis.textContent = title.slice(split);
  $('caption').replaceChildren(document.createTextNode(title.slice(0,split)),emphasis);
  $('caption').style.fontSize = title.length > 24 ? 'calc(var(--caption-size) * .72)' : '';
}
function refreshTitle() {
  const title = note.title || standard.note.title;
  writeTitle(title);
  $('write').querySelector('span').textContent = gift ? 'Read note' : note.words || note.author || title !== standard.note.title ? 'My note' : 'Add note';
  hints();
  scene?.resize();
}

/* Sound */
const box = new MusicBox();
box.name = look.name;
async function toggleSound() {
  try {
    const on = await box.toggle();
    $('sound').setAttribute('aria-pressed',String(on));
    $('sound').title = on ? 'Turn sound off' : 'Turn sound on';
    $('sound').setAttribute('aria-label',$('sound').title);
  } catch { say('Audio is unavailable in this browser.'); }
}
$('sound').onclick = toggleSound;
function speak() {
  if (look.mode === 'voice' && voiceSound) box.play(voiceSound).catch(()=>{});
}

/* Scenes */
function paintMood() {
  const mood = MOODS[look.mood];
  scene.mood = mood;
  rose.tint(mood.rose);
  document.documentElement.style.setProperty('--blush',mood.blush);
  document.documentElement.style.background = mood.base;
  document.querySelector('meta[name=theme-color]').content = mood.base;
  for (const button of $('moods').querySelectorAll('button')) {
    button.classList.toggle('current',button.dataset.mood === look.mood);
    button.setAttribute('aria-pressed',String(button.dataset.mood === look.mood));
  }
}

function switchArt(mode, animate = true) {
  if (mode === 'mirror') { openMirror(); return; }
  if (mode === 'photo' && !photo) { $('file').click(); return; }
  if (mode === 'voice' && !extra.voice) { openVoice(); return; }
  if (mode === 'moon' && !extra.moon) {
    const now = new Date();
    extra.moon = [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
    setTimeout(()=>$('moonDay').focus());
  }
  look.mode = mode;
  scene.name = look.name;
  scene.setScene(mode,mode === 'moon' ? paintMoon(moonOn(extra.moon)) : photo,animate);
  rose.show(mode === 'rose');
  if (mode === 'rose') rose.open(animate ? 5 : .01);
  if (animate) speak();
  $('choose').querySelector('span').textContent = photo ? 'Change photo' : 'Upload photo';
  $('trimLabel').hidden = mode !== 'photo';
  $('nameLabel').hidden = mode !== 'name';
  $('moonLabel').hidden = mode !== 'moon';
  $('moonDay').value = extra.moon;
  const more = {photo:'Choose another photo',voice:'Record again',draw:'Draw again'}[mode];
  $('again').hidden = !more;
  $('again').textContent = more || '';
  for (const button of $('sourceChoice').children) {
    button.classList.toggle('current',button.dataset.source === mode);
    button.setAttribute('aria-pressed',String(button.dataset.source === mode));
  }
  hints();
  memory.write();
  if (mode === 'draw' && !extra.strokes.length && !gift) startDrawing();
}

async function loadPhoto(file) {
  if (!file || gift) return;
  const stamp = ++loads;
  const url = URL.createObjectURL(file);
  try {
    const img = await imageFrom(url);
    if (stamp !== loads) return;
    await keepPicture(img,img.width,img.height);
    say('Press and hold to see the original');
  } catch {
    say('Couldn’t open that photo. Choose a JPG, PNG or WebP.');
  } finally { URL.revokeObjectURL(url); }
}
async function keepPicture(image, width, height) {
  const factor = Math.min(1,1800/Math.max(width,height));
  const resized = surface(width*factor,height*factor);
  const ctx = resized.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image,0,0,resized.width,resized.height);
  await ready;
  photo = resized;
  enter();
  switchArt('photo');
}

$('choose').onclick = () => $('file').click();
$('file').onchange = () => { loadPhoto($('file').files[0]); $('file').value = ''; };
if (!gift) {
  window.addEventListener('dragover',e=>{
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    $('drop').hidden = false;
  });
  window.addEventListener('dragleave',e=>{ if (!e.relatedTarget) $('drop').hidden = true; });
  window.addEventListener('drop',e=>{
    e.preventDefault();
    $('drop').hidden = true;
    loadPhoto(e.dataTransfer.files[0]);
  });
  window.addEventListener('paste',e=>{ if (!document.querySelector('dialog[open]')) loadPhoto(e.clipboardData.files[0]); });
}

/* Panels */
function closeAll() { document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close()); }
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.querySelectorAll('.close,.dismiss').forEach(button=>{button.onclick = () => dialog.close();});
  dialog.addEventListener('click',event=>{
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close();
  });
});
$('rebloom').onclick = () => {
  closeAll();
  scene.rebloom();
  if (look.mode === 'rose') rose.open(5);
  box.sparkle();
  speak();
  hints();
};
const panels = [['tune','settings'],['pick','scenes'],['magic','surprises']];
for (const [button,panel] of panels) $(button).onclick = () => {
  const open = $(panel).open;
  closeAll();
  if (!open) $(panel).show();
};
document.addEventListener('pointerdown',event=>{
  for (const [button,panel] of panels) {
    if ($(panel).open && !$(panel).contains(event.target) && !$(button).contains(event.target)) $(panel).close();
  }
});
for (const button of $('sourceChoice').children) button.onclick = () => switchArt(button.dataset.source);
$('again').onclick = () => {
  if (look.mode === 'photo') $('file').click();
  else if (look.mode === 'voice') openVoice();
  else startDrawing();
};
$('moonDay').onchange = () => {
  if (!isDay($('moonDay').value)) return;
  extra.moon = $('moonDay').value;
  switchArt('moon');
};
for (const [key,mood] of Object.entries(MOODS)) {
  const button = document.createElement('button'), swatch = document.createElement('i');
  const css = color => 'rgb(' + color.map(v=>Math.round(v*255)).join(' ') + ')';
  button.type = 'button';
  button.dataset.mood = key;
  swatch.style.background = 'radial-gradient(circle at 35% 30%,' + [mood.rose.light,mood.rose.mid,mood.rose.deep].map(css) + ')';
  button.append(swatch,mood.label);
  button.onclick = () => { look.mood = key; paintMood(); scene.resize(); memory.write(); };
  $('moods').append(button);
}
function setName(text) {
  look.name = text.trim() || standard.look.name;
  box.name = look.name;
  $('tuneName').textContent = look.name + '’s melody';
}
let naming;
$('name').value = look.name;
$('name').oninput = () => {
  setName($('name').value);
  clearTimeout(naming);
  naming = setTimeout(()=>switchArt('name'),350);
};
$('trim').checked = settings.trim;
$('trim').onchange = () => { settings.trim = $('trim').checked; memory.write(); };
function styleChoice() {
  for (const button of $('styleChoice').children) {
    const current = button.dataset.single === String(settings.single);
    button.classList.toggle('current',current);
    button.setAttribute('aria-pressed',String(current));
  }
  $('paceLabel').hidden = !settings.single;
}
for (const button of $('styleChoice').children) button.onclick = () => {
  settings.single = button.dataset.single === 'true';
  styleChoice();
  scene.rebloom();
  memory.write();
};
styleChoice();
function slider(key) {
  const input = $(key);
  input.value = settings[key];
  input.style.setProperty('--filled',(input.valueAsNumber-input.min)/(input.max-input.min)*100+'%');
  $(key+'Out').textContent = settings[key]+(key === 'pace' ? ' s' : '%');
}
let schedule;
sliders.forEach(key=>{
  slider(key);
  $(key).oninput = () => {
    settings[key] = $(key).valueAsNumber;
    slider(key);
    memory.write();
    if (key === 'density' && scene.photo) {
      clearTimeout(schedule);
      schedule = setTimeout(()=>scene.rebuild(),90);
    }
  };
});
$('reset').onclick = () => {
  Object.assign(settings,standard.settings);
  $('trim').checked = true;
  styleChoice();
  sliders.forEach(slider);
  scene.rebuild();
  memory.write();
};

/* Drawing with flowers */
let beforeDrawing;
function startDrawing() {
  closeAll();
  look.mode = 'draw';
  beforeDrawing = extra.strokes;
  extra.strokes = [];
  body.classList.add('drawing');
  scene.setScene('draw',null,false);
  placePaper();
  scene.started = -100;
  scene.drawing = true;
  $('drawbar').hidden = false;
  say('Draw anything. Flowers grow behind your finger.');
}
function placePaper() {
  const {left,top,width,height} = scene.box;
  Object.assign($('paper').style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
}
$('undo').onclick = () => { extra.strokes.pop(); scene.rebuild(); };
$('clear').onclick = () => { extra.strokes.length = 0; scene.rebuild(); };
$('drawn').onclick = () => {
  scene.drawing = false;
  $('drawbar').hidden = true;
  body.classList.remove('drawing');
  extra.strokes = extra.strokes.filter(s=>s.length);
  if (!extra.strokes.length) extra.strokes = beforeDrawing;
  switchArt(extra.strokes.length ? 'draw' : 'name');
};

/* Flower mirror */
let mirror;
async function openMirror() {
  closeAll();
  if (!mirror) mirror = new FlowerMirror($('glass'),scene.tiles);
  if (!mirror.gl) { say('The mirror needs a newer browser.'); return; }
  $('mirrorBox').hidden = false;
  try { await mirror.start(); }
  catch { closeMirror(); say('Allow the camera to use the mirror.'); }
}
function closeMirror() {
  mirror.stop();
  $('mirrorBox').hidden = true;
}
$('mirrorClose').onclick = closeMirror;
$('mirrorFlip').onclick = () => {
  mirror.facing = mirror.facing === 'user' ? 'environment' : 'user';
  mirror.start().catch(()=>say('No other camera found.'));
};
$('mirrorShot').onclick = () => {
  const shot = mirror.capture();
  closeMirror();
  keepPicture(shot,shot.width,shot.height);
};
$('mirrorClip').onclick = async () => {
  if (!canFilm()) { say('This browser can’t record video.'); return; }
  const button = $('mirrorClip'), take = film($('glass').captureStream(30));
  button.disabled = true;
  for (let left=6;left && mirror.stream;left--) {
    button.textContent = left+' s';
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  const clip = await take.finish();
  button.disabled = false;
  button.textContent = 'Clip';
  if (!mirror.stream) return;
  closeMirror();
  showResult('You, in flowers',clip,'Flower mirror.'+take.extension);
};

/* Surprises */
function refreshSurprises() {
  $('beatState').textContent = extra.bpm ? extra.bpm+' beats a minute' : 'The flowers beat with your real pulse.';
  $('beatButton').textContent = extra.bpm ? 'Remove' : 'Measure';
  $('secret').value = extra.secret;
  $('kissed').checked = extra.kiss;
  $('opens').value = extra.opens;
  $('tuneName').textContent = look.name+'’s melody';
  hints();
  memory.write();
}
$('beatButton').onclick = () => {
  if (extra.bpm) { extra.bpm = 0; refreshSurprises(); }
  else openPulse();
};
$('secret').oninput = () => { extra.secret = $('secret').value.trim(); hints(); memory.write(); };
$('kissed').onchange = () => { extra.kiss = $('kissed').checked; memory.write(); };
$('opens').onchange = () => {
  extra.opens = isDay($('opens').value) ? $('opens').value : '';
  extra.since = extra.opens ? today() : 0;
  if (extra.opens && dayFrom(extra.opens) <= new Date()) say('That day has already come. Pick a later one.');
  memory.write();
};
$('valentine').onclick = () => {
  const now = new Date(), year = now.getFullYear()+(now >= new Date(now.getFullYear(),1,14) ? 1 : 0);
  $('opens').value = year+'-02-14';
  $('opens').onchange();
};
$('tunePlay').onclick = () => box.preview().catch(()=>say('Audio is unavailable in this browser.'));
$('tuneSave').onclick = async () => downloadFile(await box.ringtone(),look.name.replace(/[^\p{L}\p{N} -]/gu,'')+' melody.wav');

const breath = new Breath();
let breathTimer;
function stopBreath() {
  clearTimeout(breathTimer);
  breath.stop();
  for (const id of ['blow','blowTry']) $(id).setAttribute('aria-pressed','false');
  $('blow').querySelector('span').textContent = 'Blow';
  $('blowTry').textContent = 'Try it';
}
async function toggleBreath() {
  if (breath.stream) { stopBreath(); return; }
  try {
    await box.start();
    await breath.start(box.ctx,level=>{ if (level) scene.breath = Math.max(scene.breath,level); });
    for (const id of ['blow','blowTry']) $(id).setAttribute('aria-pressed','true');
    $('blow').querySelector('span').textContent = 'Listening';
    $('blowTry').textContent = 'Stop';
    say('Blow towards the '+(touch ? 'bottom of your phone' : 'microphone'));
    breathTimer = setTimeout(stopBreath,45000);
  } catch { say('No microphone? Swipe hard across the flowers instead.'); }
}
$('blow').onclick = $('blowTry').onclick = toggleBreath;
document.addEventListener('visibilitychange',()=>{ if (document.hidden && breath.stream) stopBreath(); });

/* Heartbeat */
const pulseCamera = new PulseCamera();
let pulseSamples = [], taps = [], foundPulse = 0;
function drawWave(canvas, values) {
  const c = canvas.getContext('2d'), {width:w,height:h} = canvas;
  c.clearRect(0,0,w,h);
  if (values.length < 2) return;
  const low = Math.min(...values), high = Math.max(...values), range = Math.max(high-low,.0001);
  c.strokeStyle = MOODS[look.mood].blush;
  c.lineWidth = 5;
  c.lineJoin = c.lineCap = 'round';
  c.beginPath();
  values.forEach((v,i)=>c.lineTo(i/(values.length-1)*(w-40)+20,h-28-(v-low)/range*(h-56)));
  c.stroke();
}
function resetPulse() {
  pulseCamera.stop();
  pulseSamples = [];
  taps = [];
  foundPulse = 0;
  $('pulseText').textContent = 'Cover the back camera with a fingertip and hold still for ten seconds. Or find your pulse and tap along with it.';
  $('pulseCamera').hidden = $('pulseTap').hidden = $('pulseNote').hidden = false;
  $('pulseCamera').disabled = false;
  $('pulseDone').hidden = true;
  drawWave($('pulseWave'),[]);
}
function openPulse() { closeAll(); resetPulse(); $('pulseBox').showModal(); }
function showPulse(bpm) {
  pulseCamera.stop();
  foundPulse = Math.max(40,Math.min(180,bpm));
  const number = document.createElement('b');
  number.textContent = foundPulse;
  $('pulseText').replaceChildren(number,'beats a minute. That’s how your flowers will beat.');
  $('pulseCamera').hidden = $('pulseTap').hidden = $('pulseNote').hidden = true;
  $('pulseDone').hidden = false;
}
$('pulseCamera').onclick = async () => {
  $('pulseCamera').disabled = true;
  pulseSamples = [];
  let checked = 0;
  const began = performance.now();
  try {
    await pulseCamera.start($('pulseVideo'),sample=>{
      if (!sample.covered) {
        pulseSamples = [];
        $('pulseText').textContent = performance.now()-began > 15000 ? 'The camera can’t see your fingertip. Press gently over the lens and its light, or tap along instead.' : 'Rest a fingertip over the back camera until the lens is covered.';
        return;
      }
      pulseSamples.push(sample);
      const seconds = sample.t-pulseSamples[0].t, recent = pulseSamples.slice(-150);
      drawWave($('pulseWave'),recent.map(({v},i)=>-(v-recent.slice(Math.max(0,i-15),i+16).reduce((s,x)=>s+x.v,0)/recent.slice(Math.max(0,i-15),i+16).length)));
      if (seconds < 8) $('pulseText').textContent = 'Got it. Hold still, '+Math.ceil(10-seconds)+' more seconds.';
      else if (sample.t-checked > .5) {
        checked = sample.t;
        const found = readPulse(pulseSamples.filter(p=>p.t>sample.t-12 && p.t>pulseSamples[0].t+1));
        if (found && (seconds > 10 || found.sure > .7)) showPulse(found.bpm);
        else if (seconds > 25) $('pulseText').textContent = 'Still looking for a steady beat. Press a little softer, or tap along instead.';
      }
    });
  } catch {
    $('pulseCamera').disabled = false;
    $('pulseText').textContent = 'The camera isn’t available. Find the pulse in your neck or wrist and tap along with it.';
  }
};
$('pulseTap').onclick = () => {
  pulseCamera.stop();
  const now = performance.now();
  if (taps.length && now-taps[taps.length-1] > 2200) taps = [];
  taps.push(now);
  const gaps = taps.slice(1).map((t,i)=>t-taps[i]).sort((a,b)=>a-b);
  if (gaps.length >= 7) showPulse(Math.round(60000/gaps[Math.floor(gaps.length/2)]));
  else $('pulseText').textContent = 'Keep tapping with every beat. '+(8-taps.length)+' more.';
};
$('pulseAgain').onclick = resetPulse;
$('pulseUse').onclick = () => {
  extra.bpm = foundPulse;
  $('pulseBox').close();
  refreshSurprises();
  if (!box.on) toggleSound();
};
$('pulseBox').addEventListener('close',()=>pulseCamera.stop());

/* Voice */
const voice = new VoiceNote();
function openVoice() {
  closeAll();
  $('voiceText').textContent = 'Say it in four seconds. The louder the moment, the longer its petal.';
  $('voiceStart').disabled = false;
  $('voiceStart').textContent = 'Start recording';
  drawWave($('voiceWave'),[]);
  $('voiceBox').showModal();
}
$('voiceStart').onclick = async () => {
  const levels = [];
  $('voiceStart').disabled = true;
  try {
    if (box.on) await toggleSound();
    await box.start();
    const result = await voice.record(box.ctx,4,(level,done)=>{
      levels.push(level);
      drawWave($('voiceWave'),[0,...levels]);
      $('voiceStart').textContent = done < 1 ? 'Listening…' : 'Growing…';
    });
    if (!$('voiceBox').open) return;
    if (!result) {
      $('voiceText').textContent = 'That was too quiet to hear. Come closer and try again.';
      $('voiceStart').textContent = 'Record again';
      $('voiceStart').disabled = false;
      return;
    }
    if (voiceSound) URL.revokeObjectURL(voiceSound);
    voiceSound = URL.createObjectURL(result.sound);
    extra.voice = {levels:result.levels,seconds:result.seconds};
    $('voiceBox').close();
    switchArt('voice');
  } catch {
    $('voiceText').textContent = 'Allow the microphone to grow your voice.';
    $('voiceStart').textContent = 'Try again';
    $('voiceStart').disabled = false;
  }
};
$('voiceBox').addEventListener('close',()=>voice.stop());

/* The letter */
function draft() {
  return {title:$('dedication').value.trim()||standard.note.title,words:$('words').value.trim(),author:$('author').value.trim(),
    ask:$('ask').checked,petals:$('petals').value.split('\n').map(line=>line.trim().slice(0,160)).filter(Boolean).slice(0,40)};
}
function editLetter() {
  closeAll();
  $('dedication').value = note.title;
  $('words').value = note.words;
  $('author').value = note.author;
  $('petals').value = note.petals.join('\n');
  $('ask').checked = note.ask;
  $('words').oninput();
  $('letter').showModal();
}
function readLetter(content) {
  $('read-title').textContent = content.title;
  $('bodyText').textContent = content.words;
  $('sender').textContent = content.author;
  $('question').hidden = !content.ask;
  const c = $('pressed').getContext('2d');
  c.clearRect(0,0,440,300);
  if (scene.tiles) {
    for (const [tile,x,y,size,rotation] of [[13,334,45,62,.63],[9,245,46,90,.5],[10,66,211,120,-.3],[0,110,62,199,.2],[4,216,138,154,-.5],[10,297,102,67,.5],[12,83,280,32,-1]]) {
      sprite(c,scene.tiles[tile],x,y,size,rotation,.94,.97);
    }
  }
  $('read').showModal();
}
const beginnings = [
  'I wanted to give you flowers that would bloom every time you touched them.',
  'My favorite part of an ordinary day is the moment I get to tell you about it.',
  'If we could go back to one day together, I’d pick…',
];
let idea = 0;
$('inspire').onclick = () => {
  if ($('words').value.trim() && !beginnings.includes($('words').value)) return;
  $('words').value = beginnings[idea++%beginnings.length];
  $('inspire').lastChild.textContent = 'Try another line';
  $('words').focus();
};
$('words').oninput = () => { $('inspire').hidden = Boolean($('words').value.trim()) && !beginnings.includes($('words').value); };
$('write').onclick = () => { if (gift) readLetter(note); else editLetter(); };
$('preview').onclick = () => { isPreview = true; readLetter(draft()); };
for (const button of document.querySelectorAll('.yes')) button.onclick = () => {
  $('read').close();
  if (isPreview) return;
  writeTitle('It’s a yes.');
  scene.rebloom();
  if (look.mode === 'rose') rose.open(5);
  scene.spray(scene.box.x,scene.box.y,120,1.9);
  box.sparkle();
  if (gift) $('reply').hidden = false;
};
$('reply').onclick = async () => {
  const answer = {note:{title:'It’s a yes.',words:'',author:'',ask:false,petals:['Yes.','Yes, always.','A thousand times, yes.']},
    settings:{...standard.settings},look:{mode:'name',name:'YES',mood:look.mood},extra:{...standard.extra}};
  shareLink(await makeLink(answer),'My answer is blooming.');
};
$('editAgain').onclick = () => $('read').close();
$('read').addEventListener('close',()=>{ if (isPreview) $('words').focus(); setTimeout(()=>{isPreview = false;}); });
$('form').onsubmit = event => {
  event.preventDefault();
  note = draft();
  $('letter').close();
  refreshTitle();
  memory.write();
  scene.rebloom();
  say('Note added. Choose Send when you’re ready.');
};

/* Fullscreen and keys */
function screenChanged() {
  const expanded = document.fullscreenElement || body.classList.contains('focus');
  const label = expanded ? 'Exit fullscreen' : 'Enter fullscreen';
  $('fullscreen').setAttribute('aria-label',label);
  $('fullscreen').title = label;
  $('fullscreen').querySelector('use').setAttribute('href',expanded ? '#contract' : '#expand');
}
$('fullscreen').onclick = async () => {
  closeAll();
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (!body.classList.contains('focus')) await document.documentElement.requestFullscreen();
    else body.classList.remove('focus');
  } catch { body.classList.toggle('focus'); }
  screenChanged();
};
document.addEventListener('fullscreenchange',screenChanged);
window.addEventListener('keydown',e=>{
  if (e.key === 'Escape') {
    for (const [,panel] of panels) $(panel).close();
    if (!$('mirrorBox').hidden) closeMirror();
    body.classList.remove('focus');
    screenChanged();
  }
  if (e.code === 'Space' && e.target === body && !body.classList.contains('gated')) { e.preventDefault(); $('rebloom').click(); }
});

/* Sending */
function downloadFile(file, filename) {
  if (!file) throw new Error('Could not encode this file');
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function makeLink(content = {note,settings,look,extra,photo}) {
  const base = /^https?:$/.test(location.protocol) ? location.origin+location.pathname : HOME;
  return base+'#g='+await packGift(content,standard);
}
async function shareLink(url, text) {
  if (touch && navigator.share) {
    try { await navigator.share({title:'GUILIA',text,url}); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); say('Link copied. Paste it into a message.'); }
  catch { window.prompt('Copy this link',url); }
}
let currentLink = '';
$('download').onclick = async () => {
  closeAll();
  $('options').showModal();
  $('copy').textContent = touch && navigator.share ? 'Share' : 'Copy';
  $('copy').disabled = true;
  $('url').value = 'Wrapping it up…';
  $('linkText').textContent = {
    photo:'It carries a small, flower-sized copy of your photo. The offline card keeps it sharper.',
    voice:'It carries the shape of your voice. The offline card also plays the recording.',
  }[look.mode] || 'Nothing is uploaded. Whoever has the link can open it.';
  $('story').hidden = !canFilm();
  try {
    await ready;
    currentLink = await makeLink();
    $('url').value = $('look').href = currentLink;
    $('copy').disabled = false;
  } catch (error) {
    console.error(error);
    $('url').value = '';
    $('linkText').textContent = 'This browser can’t make links. Save the offline card instead.';
  }
};
$('url').onfocus = () => $('url').select();
$('copy').onclick = () => { $('options').close(); shareLink(currentLink,look.name === standard.look.name ? 'Something is waiting to bloom.' : look.name+', something is waiting to bloom.'); };

let resultFile;
function showResult(title, file, name, text = '') {
  closeAll();
  const url = URL.createObjectURL(file), video = file.type.startsWith('video');
  const media = document.createElement(video ? 'video' : 'img');
  if (video) media.controls = media.loop = media.playsInline = media.autoplay = media.muted = true;
  else media.alt = title;
  media.src = url;
  $('media').replaceChildren(media);
  $('result-title').textContent = title;
  $('resultText').textContent = text;
  resultFile = new File([file],name,{type:file.type});
  $('resultShare').hidden = !navigator.canShare?.({files:[resultFile]});
  $('result').showModal();
  $('result').addEventListener('close',()=>{ $('media').replaceChildren(); URL.revokeObjectURL(url); },{once:true});
}
$('resultSave').onclick = () => downloadFile(resultFile,resultFile.name);
$('resultShare').onclick = () => navigator.share({files:[resultFile]}).catch(()=>{});

async function makeCode() {
  await document.fonts.ready;
  const picture = paintCode(await makeLink(),look.name,'Scan to make it bloom');
  if (!picture) { say('Too much to fit in a code. Use a shorter note, or a scene without a photo.'); return; }
  const file = await new Promise(resolve=>picture.toBlob(resolve,'image/png'));
  showResult('Your flower code',file,'GUILIA flower code.png','Print it, tuck it in a book or tape it to a gift. Any phone camera can read it.');
}

function drawTitle(ctx, x, y, width, fullSize) {
  const title = note.title || standard.note.title;
  const split = title.lastIndexOf(' ')+1;
  const words = [title.slice(0,split),title.slice(split)];
  const font = (size,i) => (i ? 'italic ' : '')+'500 '+size+'px Cormorant, Georgia, serif';
  const measure = size => words.map((text,i)=>{ ctx.font = font(size,i); return ctx.measureText(text).width; });
  const [a,b] = measure(fullSize);
  const size = fullSize*Math.min(1,width/(a+b));
  const [first,last] = measure(size);
  let left = x-(first+last)/2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  words.forEach((word,i)=>{
    ctx.font = font(size,i);
    ctx.fillStyle = i ? MOODS[look.mood].blush : '#fff4f2';
    ctx.fillText(word,left,y);
    left += first;
  });
}

// Compose a picture away from the page, without its shape or controls.
function stage(width, height, dpr, place) {
  const copy = Object.create(scene);
  Object.assign(copy,{w:width,h:height,dpr,box:place(scene.box.width/scene.box.height),canvas:surface(width*dpr,height*dpr),
    cursor:{x:0,y:0,force:0},started:-100,reveal:0,gust:0,breath:0,sparks:[],pulses:[]});
  copy.ctx = copy.canvas.getContext('2d');
  copy.background();
  copy.rebuild();
  return copy;
}
const frameFor = (x,y,width,ratio) => ({x,y,width,height:width/ratio,left:x-width/2,top:y-width/ratio/2});

async function makePrint() {
  await document.fonts.ready;
  const shape = scene.box.width/scene.box.height;
  const w = shape > 1.4 ? 1450 : 1080, h = shape > 1.4 ? 1080 : shape < .87 ? 1500 : 1250;
  const x = w*.5, y = (h-170)*.5;
  const print = stage(w,h,2,ratio=>frameFor(x,y,Math.min(w*.86,(h-302)*ratio),ratio));
  print.beat = () => 1;
  print.render();
  const ctx = print.ctx;
  if (look.mode === 'rose') {
    const flower = rose.picture(w*2,h*2,x*2,y*2,Math.min(w,h-240)*2);
    if (flower) ctx.drawImage(flower,0,0,w,h);
  }
  drawTitle(ctx,x,h-138,w*.86,88);
  const underline = ctx.createLinearGradient(x-86,0,x+86,0);
  underline.addColorStop(0,'#e49cb900');
  underline.addColorStop(.5,'#e49cb9');
  underline.addColorStop(1,'#e49cb900');
  ctx.fillStyle = underline;
  ctx.fillRect(x-86,h-61,172,1);
  ctx.translate(x,h-61);
  ctx.rotate(Math.PI/4);
  ctx.fillStyle = '#ffcadb';
  ctx.fillRect(-3,-3,6,6);
  downloadFile(await new Promise(resolve=>print.canvas.toBlob(resolve,'image/png')),'GUILIA.png');
}

// An upright film: the rose opens, lets go of its petals, and the scene grows in its place.
async function makeFilm(status) {
  await document.fonts.ready;
  await box.start();
  const W = 720, H = 1280, w = 440, h = 440*H/W, y = h*.42;
  const show = stage(w,h,W/w,ratio=>frameFor(w/2,y,Math.min(w*(look.mode === 'heart' ? .82 : .9),h*.56*ratio),ratio));
  show.settings = {...settings,single:true,pace:7};
  const start = show.time, flower = new Rose(surface(W,H));
  flower.tint(MOODS[look.mood].rose);
  flower.beat = () => show.beat();
  const only = look.mode === 'rose' || !flower.gl;
  const opening = flower.gl ? 4.4 : 0, grow = look.mode === 'rose' ? Infinity : opening+(opening ? .9 : 0);
  const total = look.mode === 'rose' ? 9 : grow+show.building+3.4;
  show.started = start+Math.min(grow,1e6);
  flower.open(opening);
  const sound = box.ctx.createMediaStreamDestination(), graph = box.graph(box.ctx,sound,2.6);
  scene.paused = true;
  const reel = new MediaStream([...show.canvas.captureStream(30).getVideoTracks(),...sound.stream.getAudioTracks()]);
  let take = film(reel), warm = performance.now()+2400, hold = 0;
  await new Promise((resolve,reject)=>{
    let last = performance.now(), released = only;
    const step = now => {
      try {
        if (warm) {
          // Encoders drop frames while they start, first on a take nobody keeps and then on a still bud.
          show.render();
          show.ctx.setTransform(show.dpr,0,0,show.dpr,0,0);
          if (flower.gl) { flower.draw(W/2,H*.42,W*.98,W,H); show.ctx.drawImage(flower.canvas,0,0,w,h); }
          status('Setting up the camera…');
          if (now > warm) {
            if (!hold) {
              take.finish().catch(()=>{});
              take = film(reel);
              hold = 1;
              warm = now+2300;
            } else {
              for (let i=0;i*BAR<total-1.5;i++) box.bar(graph,i,box.ctx.currentTime+.15+i*BAR);
              warm = 0;
            }
          }
          last = now;
          requestAnimationFrame(step);
          return;
        }
        const dt = Math.min(.1,(now-last)/1000);
        last = now;
        show.time += dt;
        show.windTime += dt*settings.wind*.021;
        const t = show.time-start;
        if (t >= total) { resolve(); return; }
        flower.time += dt;
        flower.advance(dt);
        if (!released && t >= opening) { released = true; flower.release(1.5); show.spray(w/2,y,60,1.1); }
        show.sparks = show.sparks.filter(s=>show.time-s.t<s.span);
        show.render();
        const ctx = show.ctx;
        ctx.setTransform(show.dpr,0,0,show.dpr,0,0);
        if (flower.gl && flower.scatter < 1) {
          flower.draw(W/2,H*.42,W*.98,W,H);
          ctx.drawImage(flower.canvas,0,0,w,h);
        }
        ctx.globalAlpha = smooth((t-total+5)/1.6);
        drawTitle(ctx,w/2,h*.795,w*.86,46);
        ctx.globalAlpha = .62;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff4f2';
        ctx.font = '500 15px Cormorant, Georgia, serif';
        ctx.letterSpacing = '4px';
        ctx.fillText('GUILIA',w/2+2,h*.945);
        ctx.letterSpacing = '0px';
        ctx.globalAlpha = 1;
        status('Filming, '+Math.ceil(total-t)+' s left. Keep this page open.');
        requestAnimationFrame(step);
      } catch (error) { reject(error); }
    };
    requestAnimationFrame(step);
  }).finally(()=>{ scene.paused = false; flower.gl?.getExtension('WEBGL_lose_context')?.loseContext(); });
  const movie = await take.finish();
  graph.master.disconnect();
  if ($('options').open) showResult('Your story',movie,'GUILIA story.'+take.extension);
}

async function resource(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Unable to include '+path);
  return response;
}
async function dataURL(path) {
  const blob = await (await resource(path)).blob();
  return new Promise((resolve,reject)=>{
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}
async function makeCard() {
  // Only the chosen scene is embedded. There are no uploads or outside files.
  const portrait = look.mode === 'photo' ? photo : null;
  const parts = {renderer:'bloom',petalrose:'rose',music:'sound',links:'link',senses:'senses',app:'app'};
  const text = async path => (await resource(path)).text();
  const [html,css,icon,flowers,heart,sans,serif,recording,...code] = await Promise.all([
    text('./index.html'),text('./styles.css'),dataURL('./assets/logo.svg'),dataURL('./assets/botanicals.webp'),
    look.mode === 'heart' ? dataURL('./assets/heart.webp') : null,text('./assets/sans/LICENSE'),text('./assets/serif/LICENSE'),
    look.mode === 'voice' && voiceSound ? dataURL(voiceSound) : null,
    ...Object.values(parts).map(name=>text('./'+name+'.js')),
  ]);
  const page = new DOMParser().parseFromString(html,'text/html');
  const style = page.createElement('style');
  const urls = Array.from(css.matchAll(/url\('([^']+\.woff2)'\)/g),match=>match[1]);
  const faces = await Promise.all(urls.map(dataURL));
  style.textContent = urls.reduce((s,url,i)=>s.replace(url,faces[i]),css);
  page.querySelector('link[rel=stylesheet]').replaceWith(style);
  page.querySelector('link[rel=icon]').href = icon;
  page.getElementById('mirrors').remove();
  const payload = page.createElement('script');
  payload.id = 'keepsake';
  payload.type = 'application/json';
  payload.textContent = JSON.stringify({note,settings,look,extra,photo:portrait?.toDataURL('image/webp',.95),voiceSound:recording,
    flowers,heart,licenses:[sans,serif]}).replaceAll('<','\\u003c');
  page.body.prepend(payload);
  Object.keys(parts).forEach((id,i)=>{
    const inline = page.getElementById(id);
    inline.removeAttribute('src');
    inline.textContent = code[i];
  });
  const file = new Blob(['<!doctype html>\n',page.documentElement.outerHTML],{type:'text/html;charset=utf-8'});
  downloadFile(file,'For you - GUILIA.html');
}
const jobs = {card:makeCard,still:makePrint,code:makeCode,story:makeFilm};
for (const [id,save] of Object.entries(jobs)) $(id).onclick = async () => {
  const status = $(id).querySelector('small'), normal = status.textContent;
  const lock = busy => Object.keys(jobs).forEach(job=>{$(job).disabled = busy;});
  lock(true);
  status.textContent = 'Preparing your file…';
  try {
    await ready;
    await save(text=>{status.textContent = text;});
    $('options').close();
  } catch (error) {
    console.error(error);
    $('options').close();
    say('Couldn’t make that file. Reload the page and try again.');
  } finally {
    status.textContent = normal;
    lock(false);
  }
};

/* Start */
scene = new FlowerScene($('scene'),settings,x=>box.touch(x));
scene.extra = extra;
rose = new Rose($('rose'));
rose.beat = () => scene.beat();
rose.wind = () => scene.gust;
if (!rose.gl) {
  $('sourceChoice').querySelector('[data-source=rose]').hidden = true;
  if (look.mode === 'rose') look.mode = 'name';
}
scene.onBeat = () => {
  box.thump();
  if (box.on && touch && gift) navigator.vibrate?.([26,130,18]);
};
scene.onSecret = () => { stopBreath(); hints(); $('scene').setAttribute('aria-label','Under the flowers it says: '+extra.secret); };
scene.onTogether = (x,y) => {
  scene.spray(x,y,130,1.7);
  box.sparkle();
  whisper('Better together.',x,y);
};
paintMood();
refreshTitle();
refreshSurprises();

// Shaking a phone brings down a storm of petals.
let lastStorm = 0;
window.addEventListener('devicemotion',e=>{
  const a = e.acceleration;
  if (!a || Math.hypot(a.x||0,a.y||0,a.z||0) < 17 || e.timeStamp-lastStorm < 1100 || !scene.tiles) return;
  lastStorm = e.timeStamp;
  scene.storm();
});

// A quick tap brings up the next petal note; drags and holds keep their own gestures.
let press = null, petal = 0, whisperTimer;
function whisper(text, x, y) {
  const w = $('whisper');
  w.classList.remove('show');
  w.textContent = text;
  const half = w.offsetWidth/2+14;
  w.style.left = Math.max(half,Math.min(scene.w-half,x))-w.offsetWidth/2+'px';
  w.style.top = Math.max(80,Math.min(scene.h-w.offsetHeight-150,y-w.offsetHeight-22))+'px';
  w.classList.add('show');
  clearTimeout(whisperTimer);
  whisperTimer = setTimeout(()=>w.classList.remove('show'),4600);
}
$('scene').addEventListener('pointerdown',e=>{press = {x:e.clientX,y:e.clientY,last:e.clientX,at:e.timeStamp};});
$('scene').addEventListener('pointermove',e=>{
  if (!press || look.mode !== 'rose') return;
  rose.pull = Math.max(-5,Math.min(5,rose.pull+(e.clientX-press.last)*.035));
  press.last = e.clientX;
});
$('scene').addEventListener('pointercancel',()=>{press = null;});
$('scene').addEventListener('pointerup',e=>{
  const start = press;
  press = null;
  if (!start || !note.petals.length || scene.drawing || body.classList.contains('gated')) return;
  if (e.timeStamp-start.at > 260 || Math.hypot(e.clientX-start.x,e.clientY-start.y) > 10) return;
  whisper(note.petals[petal++%note.petals.length],e.clientX,e.clientY);
});

/* The gate */
const hiddenAtGate = [document.querySelector('header'),document.querySelector('.dock'),$('scene')];
function enter() {
  body.classList.remove('gated','opening','locked');
  $('kiss').hidden = true;
  hiddenAtGate.forEach(part=>{part.inert = false;});
}
async function openGate(music) {
  if (body.classList.contains('opening') || body.classList.contains('locked')) return;
  if (!gift && $('who').value.trim()) {
    setName($('who').value);
    $('name').value = look.name;
    look.mode = look.mode === 'photo' ? 'name' : look.mode;
    memory.write();
  }
  body.classList.add('opening');
  $('who').blur();
  if (music && !box.on) toggleSound();
  await Promise.all([ready,document.fonts.ready,rose.open(calm ? .6 : 5.6)]);
  if (!body.classList.contains('gated')) return;
  if (look.mode === 'rose') {
    enter();
    scene.setScene('rose',null,false);
    switchArt('rose',false);
    return;
  }
  if (!calm) scene.spray(scene.box.x,scene.box.y,70,1.5);
  await rose.release(calm ? .3 : 1.5);
  if (!body.classList.contains('gated')) return;
  enter();
  switchArt(look.mode);
}
$('open').onclick = () => openGate(true);
$('openQuiet').onclick = () => openGate(false);
$('who').onkeydown = e => { if (e.key === 'Enter') openGate(true); };
hiddenAtGate.forEach(part=>{part.inert = true;});

// Until its day comes, the bud opens a little further every day.
function waitForDay() {
  const day = dayFrom(extra.opens), began = (extra.since || today())*864e5;
  body.classList.add('locked');
  $('gate-line').textContent = 'Opens on '+dayText(extra.opens,{day:'numeric',month:'long'});
  $('countdown').hidden = false;
  const tick = () => {
    const left = day-Date.now();
    if (left <= 0) {
      clearInterval(clock);
      body.classList.remove('locked');
      $('countdown').hidden = true;
      rose.bloom = 0;
      setGate();
      return;
    }
    const s = Math.floor(left/1000), days = Math.floor(s/86400), two = n => String(n).padStart(2,'0');
    $('countdown').textContent = (days ? days+(days === 1 ? ' day ' : ' days ') : '')+two(Math.floor(s/3600)%24)+':'+two(Math.floor(s/60)%60)+':'+two(s%60);
    rose.bloom = .06+.24*limit((Date.now()-began)/Math.max(864e5,day-began));
  };
  const clock = setInterval(tick,1000);
  tick();
}

// Lips on glass arrive as a wide touch or several at once. Holding a finger there works as well.
async function waitForKiss() {
  rose.show(false);
  $('gate-line').textContent = 'Sealed with a kiss. Press your lips to the flowers.';
  $('open').hidden = true;
  $('openQuiet').textContent = 'Open without a kiss';
  $('openQuiet').onclick = () => kissed(false);
  await ready;
  scene.setScene('lips');
  const place = () => {
    const {left,top,width,height} = scene.box;
    Object.assign($('kiss').style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  };
  place();
  window.addEventListener('resize',()=>setTimeout(place,60));
  $('kiss').hidden = false;
  let began = 0, wide = false, done = false;
  async function kissed(music) {
    if (done) return;
    done = true;
    $('kiss').hidden = true;
    navigator.vibrate?.(60);
    if (music) toggleSound();
    scene.clearing = true;
    scene.breath = .6;
    body.classList.add('opening');
    await new Promise(resolve=>setTimeout(resolve,calm ? 200 : 1300));
    body.classList.remove('opening');
    scene.setScene('rose',null,false);
    rose.show(true);
    openGate(false);
  }
  const lips = $('kiss');
  lips.onpointerdown = e => {
    if (!began) began = e.timeStamp;
    else wide = true;
    lips.classList.add('pressed');
  };
  lips.onpointermove = e => { if (began && Math.max(e.width,e.height) > 46) wide = true; };
  const lift = e => {
    if (!began) return;
    const held = e.timeStamp-began;
    began = 0;
    lips.classList.remove('pressed');
    if (held > (wide ? 180 : 500)) kissed(true);
    else say('A little longer');
    wide = false;
  };
  lips.onpointerup = lips.onpointercancel = lift;
  lips.oncontextmenu = e => e.preventDefault();
  lips.onclick = e => { if (e.detail === 0) kissed(true); };
}

function setGate() {
  if (gift && extra.opens && dayFrom(extra.opens) > new Date()) waitForDay();
  else {
    $('gate-line').textContent = 'Something is waiting to bloom.';
    if (gift && extra.kiss) waitForKiss();
  }
}
if (gift) {
  document.title = 'GUILIA';
  $('maker').hidden = false;
  $('blow').hidden = !extra.secret;
  if (!note.words && !note.author && !note.ask) { $('write').hidden = true; body.classList.add('simple'); }
} else {
  $('open').textContent = 'Make it bloom';
  $('openQuiet').textContent = 'Bloom without music';
  if (look.name !== standard.look.name) $('who').value = look.name;
  if (brokenLink) setTimeout(()=>say('That link is incomplete. Ask for it to be sent again.'),900);
}
rose.show(true);

let resizeId;
const watch = new ResizeObserver(() => {
  cancelAnimationFrame(resizeId);
  resizeId = requestAnimationFrame(()=>{ scene.resize(); if (scene.drawing) placePaper(); });
});
watch.observe($('garden'));
watch.observe($('caption'));
watch.observe($('artbox'));
const ready = Promise.all([
  gift?.heart ? imageFrom(gift.heart) : !gift || look.mode === 'heart' ? imageFrom('./assets/heart.webp') : null,
  imageFrom(gift?.flowers || './assets/botanicals.webp'),
  gift?.photo ? imageFrom(gift.photo).catch(()=>null) : null,
]).then(([heart,atlas,picture])=>{
  scene.init(heart,atlas);
  if (picture) {
    // A photo from a link is tiny, so smooth it before it sits behind the flowers.
    const k = Math.max(1,900/Math.max(picture.width,picture.height));
    photo = surface(picture.width*k,picture.height*k);
    const ctx = photo.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(picture,0,0,photo.width,photo.height);
  } else if (look.mode === 'photo') look.mode = 'name';
}).catch(error=>{
  say('The flower artwork could not load. Reopen this page to try again.');
  console.error(error);
});
setGate();
