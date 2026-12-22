const $ = id => document.getElementById(id);
const gift = $('keepsake') ? JSON.parse($('keepsake').textContent) : null;
const defaults = {density:65,size:100,wind:34};
const settings = {...defaults, trim:true,...gift?.settings};
const emptyNote = {title:'For you, always.',words:'',author:''};
let note = gift?.note || {...emptyNote};
let photo = null, scene, timer, loads = 0;
let isPreview = false;
const touch = matchMedia('(pointer:coarse)').matches;

function say(text) {
  clearTimeout(timer);
  $('status').textContent = text;
  $('status').classList.add('show');
  timer = setTimeout(() => $('status').classList.remove('show'), 3400);
}

function imageFrom(url) {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

function refreshTitle() {
  const title = note.title || emptyNote.title;
  const split = title.lastIndexOf(' ') + 1;
  const emphasis = document.createElement('em');
  emphasis.textContent = title.slice(split);
  $('caption').replaceChildren(document.createTextNode(title.slice(0,split)),emphasis);
  $('caption').style.fontSize = title.length > 24 ? 'calc(var(--caption-size) * .72)' : '';
  $('write').querySelector('span').textContent = gift ? 'Read note' : note.words || note.author || title !== emptyNote.title ? 'My note' : 'Add note';
  $('gesture').textContent = touch ? 'Drag to scatter' : 'Move to scatter';
  $('tap').textContent = scene?.photo ? 'Hold to reveal' : touch ? 'Tap to bloom' : 'Click to bloom';
  scene?.resize();
}

// Quiet, user-initiated music box with resonant partials and a short echo.
let audio, master, echo, clock, step = 0, soundOn = false;
function chime(midi, at, level=.053, length=3.5) {
  if (!soundOn) return;
  const hz = 440 * 2**((midi-69)/12);
  for (const [ratio, amp, tail] of [[1,1,1],[2,.21,.51],[3.004,.055,.24]]) {
    const oscillator = audio.createOscillator(), volume = audio.createGain();
    oscillator.frequency.value = hz*ratio;
    volume.gain.setValueAtTime(.00001,at);
    volume.gain.exponentialRampToValueAtTime(amp*level,at+.035);
    volume.gain.exponentialRampToValueAtTime(.00001,at+length*tail);
    oscillator.connect(volume);
    volume.connect(master);
    volume.connect(echo);
    oscillator.start(at);
    oscillator.stop(at+length*tail+.05);
  }
}
function phrase() {
  if (document.hidden || !soundOn) return;
  const notes = [[50,57,64,66,69,76],[47,54,62,66,69,73],[43,50,59,62,66,69],[45,52,59,64,69,73]][step++%4];
  const now = audio.currentTime;
  chime(notes[0],now,.068,5.7);
  [1,2,3,4,5,3].forEach((n,i)=>chime(notes[n],now+.42*i+.13,i===4?.023:.039,3.8));
}
$('sound').onclick = async () => {
  try {
    if (!audio) {
      audio = new AudioContext();
      master = audio.createGain();
      master.gain.value = 0;
      master.connect(audio.destination);
      echo = audio.createDelay();
      echo.delayTime.value = .57;
      const tail = audio.createGain();
      tail.gain.value=.23;
      echo.connect(tail);
      tail.connect(master);
      tail.connect(echo);
    }
    await audio.resume();
    soundOn = !soundOn;
    master.gain.setTargetAtTime(soundOn?.78:0,audio.currentTime,.07);
    if(soundOn){ phrase(); clock=setInterval(phrase,3400); }
    else clearInterval(clock);
    $('sound').setAttribute('aria-pressed', String(soundOn));
    $('sound').title = soundOn ? 'Turn sound off' : 'Turn sound on';
    $('sound').setAttribute('aria-label',$('sound').title);
  } catch { say('Audio is unavailable in this browser.'); }
};

function playTouch(x) {
  if(soundOn) chime([69,73,74,76,81,85,86][Math.min(6,Math.floor(x*7))],audio.currentTime,.048,2.4);
}

function switchArt(activePhoto) {
  scene.setPhoto(activePhoto);
  $('choose').querySelector('span').textContent = activePhoto ? 'Change photo' : 'Upload photo';
  $('sourceChoice').hidden = !photo;
  $('trimLabel').hidden = !activePhoto;
  $('tap').textContent = activePhoto ? 'Hold to reveal' : touch ? 'Tap to bloom' : 'Click to bloom';
  for(const button of $('sourceChoice').children) {
    button.classList.toggle('current',button.dataset.source === (activePhoto ? 'photo' : 'heart'));
  }
  $('privacy').textContent = activePhoto
    ? 'The offline card includes a resized copy of your photo. Open it in a browser.'
    : 'Open the card in a browser. It works offline.';
}

async function loadPhoto(file) {
  if (!file || gift) return;
  const stamp = ++loads;
  const url = URL.createObjectURL(file);
  try {
    const img = await imageFrom(url);
    if (stamp!==loads) return;
    const factor = Math.min(1,1800/Math.max(img.width,img.height));
    const resized = surface(img.width*factor, img.height*factor);
    const ctx=resized.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,resized.width,resized.height);
    await ready;
    if(stamp!==loads) return;
    photo = resized;
    switchArt(photo);
    say('Press and hold to see the original');
  } catch {
    say('Couldn’t open that photo. Choose a JPG, PNG or WebP.');
  } finally {URL.revokeObjectURL(url);}
}

$('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  loadPhoto($('file').files[0]);
  $('file').value='';
};
if (!gift) {
  window.addEventListener('dragover', e=>{
    if(!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    $('drop').hidden = false;
  });
  window.addEventListener('dragleave', e=>{ if(!e.relatedTarget) $('drop').hidden=true; });
  window.addEventListener('drop',e=>{
    e.preventDefault();
    $('drop').hidden=true;
    loadPhoto(e.dataTransfer.files[0]);
  });
  window.addEventListener('paste',e=>{
    if(!document.querySelector('dialog[open]')) loadPhoto(e.clipboardData.files[0]);
  });
}

function closeAll() { document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close()); }
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.querySelectorAll('.close,.dismiss').forEach(button=>button.onclick=()=>dialog.close());
  dialog.addEventListener('click',event=>{
    if(event.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom) dialog.close();
  });
});
$('rebloom').onclick = () => {
  closeAll();
  scene.rebloom();
  if (soundOn) [62,69,73,76,81].forEach((note,i)=>chime(note,audio.currentTime+i*.11));
};
$('tune').onclick = () => {
  if($('settings').open) $('settings').close();
  else $('settings').show();
};
document.addEventListener('pointerdown',event=>{
  if($('settings').open && !$('settings').contains(event.target) && !$('tune').contains(event.target)) $('settings').close();
});
for(const button of $('sourceChoice').children) button.onclick = () => switchArt(button.dataset.source==='heart'?null:photo);
$('trim').onchange = () => {settings.trim = $('trim').checked;};

function slider(key) {
  const input=$(key);
  input.value=settings[key];
  input.style.setProperty('--filled', (input.valueAsNumber-input.min)/(input.max-input.min)*100+'%');
  $(key+'Out').textContent = settings[key]+'%';
}
let schedule;
Object.keys(defaults).forEach(key=>{
  slider(key);
  $(key).oninput = () => {
    settings[key] = $(key).valueAsNumber;
    slider(key);
    if (key==='density' && scene.photo) {
      clearTimeout(schedule);
      schedule = setTimeout(()=>scene.rebuild(),90);
    }
  };
});
$('reset').onclick = () => {
  Object.assign(settings,defaults);
  settings.trim = $('trim').checked = true;
  Object.keys(defaults).forEach(slider);
  scene.rebuild();
};

function draft() {
  return {title:$('dedication').value.trim()||emptyNote.title, words:$('words').value.trim(), author:$('author').value.trim()};
}
function editLetter() {
  closeAll();
  $('dedication').value=note.title;
  $('words').value=note.words;
  $('author').value=note.author;
  $('words').oninput();
  $('letter').showModal();
}
function readLetter(content) {
  $('read-title').textContent=content.title;
  $('bodyText').textContent=content.words;
  $('sender').textContent=content.author;
  const c=$('pressed').getContext('2d');
  c.clearRect(0,0,440,300);
  if (scene.tiles) {
    for(const [tile,x,y,size,rotation] of [[13,334,45,62,.63],[9,245,46,90,.5],[10,66,211,120,-.3],[0,110,62,199,.2],[4,216,138,154,-.5],[10,297,102,67,.5],[12,83,280,32,-1]]) {
      sprite(c,scene.tiles[tile],x,y,size,rotation,.94,.97);
    }
  }
  $('read').showModal();
}
const beginnings=[
  'I wanted to give you flowers that would bloom every time you touched them.',
  'My favorite part of an ordinary day is the moment I get to tell you about it.',
  'If we could go back to one day together, I’d pick…',
];
let idea = 0;
$('inspire').onclick = () => {
  if ($('words').value.trim() && !beginnings.includes($('words').value)) return;
  $('words').value=beginnings[idea++%beginnings.length];
  $('inspire').lastChild.textContent = 'Try another line';
  $('words').focus();
};
$('words').oninput = () => {
  $('inspire').hidden = Boolean($('words').value.trim()) && !beginnings.includes($('words').value);
};
$('write').onclick = () => {
  if (gift) {scene.rebloom(); readLetter(note);}
  else editLetter();
};
$('preview').onclick = () => {
  isPreview=true;
  readLetter(draft());
};
$('editAgain').onclick = () => $('read').close();
$('read').onclose = () => {if(isPreview) $('words').focus(); isPreview=false;};
$('form').onsubmit = event => {
  event.preventDefault();
  note=draft();
  $('letter').close();
  refreshTitle();
  scene.rebloom();
  say('Note added · Save the interactive card to include it');
};

function screenChanged() {
  const expanded = document.fullscreenElement || document.body.classList.contains('focus');
  const label = expanded ? 'Exit fullscreen' : 'Enter fullscreen';
  $('fullscreen').setAttribute('aria-label',label);
  $('fullscreen').title = label;
  $('fullscreen').querySelector('use').setAttribute('href',expanded?'#contract':'#expand');
}
$('fullscreen').onclick=async()=>{
  closeAll();
  try{
    if(document.fullscreenElement) await document.exitFullscreen();
    else if(!document.body.classList.contains('focus')) await document.documentElement.requestFullscreen();
    else document.body.classList.remove('focus');
  }catch{ document.body.classList.toggle('focus'); }
  screenChanged();
};
document.addEventListener('fullscreenchange',screenChanged);
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if ($('settings').open) $('settings').close();
    document.body.classList.remove('focus');
    screenChanged();
  }
  if(e.code==='Space' && e.target===document.body) {e.preventDefault();$('rebloom').click();}
});

function downloadFile(file, filename) {
  if (!file) throw new Error('Could not encode this file');
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

async function makePrint() {
  await document.fonts.ready;
  // Compose a high resolution print independently of the browser's aspect ratio and controls.
  const print = Object.create(scene);
  const ratio = scene.box.width/scene.box.height;
  print.w = ratio > 1.4 ? 1450 : 1080;
  print.h = ratio > 1.4 ? 1080 : ratio < .87 ? 1500 : 1250;
  print.dpr = 2;
  const width = Math.min(print.w*.86, (print.h-302)*ratio);
  const height = width/ratio;
  const x = print.w*.5, y = (print.h-170)*.5;
  print.box = {x,y,width,height,left:x-width/2,top:y-height/2};
  print.canvas = surface(print.w*2,print.h*2);
  print.ctx = print.canvas.getContext('2d');
  print.cursor = {x:0,y:0,force:0};
  print.started = -100;
  print.reveal = 0;
  print.sparks = [];
  print.pulses = [];
  print.background();
  print.rebuild();
  print.render();
  const ctx=print.ctx;
  const title=note.title || emptyNote.title;
  const split=title.lastIndexOf(' ')+1;
  const words = [title.slice(0,split),title.slice(split)];
  const font = (size,i) => (i ? 'italic ' : '') + '500 ' + size + 'px Cormorant, Georgia, serif';
  const measure = size => words.map((text,i) => {
    ctx.font = font(size,i);
    return ctx.measureText(text).width;
  });
  const fullSize = 88;
  const [a,b]=measure(fullSize);
  const size=fullSize*Math.min(1,print.w*.86/(a+b));
  const [first,last]=measure(size);
  let left=x-(first+last)/2;
  ctx.textBaseline='middle';
  words.forEach((word,i)=>{
    ctx.font=font(size,i);
    ctx.fillStyle=i ? '#ffc1d3' : '#fff4f2';
    ctx.fillText(word,left,print.h-138);
    left+=first;
  });
  const underline = ctx.createLinearGradient(x-86,0,x+86,0);
  underline.addColorStop(0,'#e49cb900');
  underline.addColorStop(.5,'#e49cb9');
  underline.addColorStop(1,'#e49cb900');
  ctx.fillStyle=underline;
  ctx.fillRect(x-86,print.h-61,172,1);
  ctx.translate(x,print.h-61);
  ctx.rotate(Math.PI/4);
  ctx.fillStyle='#ffcadb';
  ctx.fillRect(-3,-3,6,6);
  const png = await new Promise(resolve=>print.canvas.toBlob(resolve,'image/png'));
  downloadFile(png,'Petal Field.png');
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
  // Only the selected portrait is embedded. There are no public uploads or external assets.
  const portrait = scene.photo;
  const snapshot = {note:{...note},settings:{...settings},photo:portrait?.toDataURL('image/webp',.95)};
  const text = async path => (await resource(path)).text();
  const [html,css,renderer,app,flowers,heart,sans,serif] = await Promise.all([
    text('./index.html'),text('./styles.css'),text('./bloom.js'),text('./app.js'),
    dataURL('./assets/botanicals.png'),portrait ? null : dataURL('./assets/heart.png'),
    text('./assets/sans/LICENSE'),text('./assets/serif/LICENSE')
  ]);
  const page = new DOMParser().parseFromString(html,'text/html');
  const style = page.createElement('style');
  const urls = Array.from(css.matchAll(/url\('([^']+\.woff2)'\)/g), match=>match[1]);
  const faces = await Promise.all(urls.map(dataURL));
  style.textContent = urls.reduce((s,url,i)=>s.replace(url,faces[i]),css);
  page.querySelector('link[rel=stylesheet]').replaceWith(style);
  const payload = page.createElement('script');
  payload.id='keepsake';
  payload.type='application/json';
  payload.textContent=JSON.stringify({...snapshot,flowers,heart,licenses:[sans,serif]}).replaceAll('<','\\u003c');
  page.body.prepend(payload);
  page.body.classList.add('recipient');
  for(const [id,code] of [['renderer',renderer],['app',app]]) {
    const inline = page.getElementById(id);
    inline.removeAttribute('src');
    inline.textContent=code;
  }
  const file = new Blob(['<!doctype html>\n',page.documentElement.outerHTML], {type:'text/html;charset=utf-8'});
  downloadFile(file,'For you - Petal Field.html');
}

$('download').onclick=()=>{ closeAll(); $('options').showModal(); };
for (const [id,save] of [['card',makeCard],['still',makePrint]]) {
  $(id).onclick=async()=>{
    const status=$(id).querySelector('small');
    const normal=status.textContent;
    $('still').disabled=$('card').disabled=true;
    status.textContent='Preparing your file…';
    try {
      await ready;
      await save();
      $('options').close();
    } catch (error) {
      console.error(error);
      $('options').close();
      say('Couldn’t save the file. Reopen Petal Field from the local server and try again.');
    } finally {
      status.textContent=normal;
      $('still').disabled=$('card').disabled=false;
    }
  };
}

refreshTitle();
scene = new FlowerScene($('scene'),settings,playTouch);
let resizeId;
const watch = new ResizeObserver(() => {
  cancelAnimationFrame(resizeId);
  resizeId=requestAnimationFrame(()=>scene.resize());
});
watch.observe($('garden'));
watch.observe($('caption'));
watch.observe($('artbox'));
if (gift) {
  document.body.classList.add('recipient');
  document.title = note.title;
  if (!note.words && !note.author) { $('write').hidden=true; document.body.classList.add('simple'); }
}
const ready = Promise.all([
  gift?.photo ? null : imageFrom(gift?.heart || './assets/heart.png'),
  imageFrom(gift?.flowers || './assets/botanicals.png'),
  gift?.photo ? imageFrom(gift.photo) : null
]).then(([heart,atlas,photoImage])=>{
  scene.init(heart,atlas);
  if (photoImage) {
    scene.setPhoto(photoImage,false);
    $('tap').textContent = 'Hold to reveal';
  }
  if (gift) scene.rebloom();
}).catch(error=>{
  say('The flower artwork could not load. Reopen this page to try again.');
  console.error(error);
});
