/* A whole Valentine inside one link. It sits after the #, which browsers never send to a server. */
'use strict';
const HOME = 'https://aryanjaykadu.github.io/petal-field/';
const SCENES = ['name','heart','rose','photo','moon','voice','draw'];
const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

const plain = (value,max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,max) : '';
const between = (value,low,high,fallback) => Number.isFinite(value) ? Math.max(low,Math.min(high,value)) : fallback;
const isDay = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value));
const today = () => Math.floor(Date.now()/864e5);

async function squeeze(bytes, stream, most = 200000) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {reader.cancel(); throw new Error('Too large');}
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
function toText(bytes) {
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
const toBytes = text => Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));

// Strokes become pairs of letters on a 0-1295 grid; a dot starts a new stroke.
const pair = n => {const k = Math.round(limit(n)*1295); return DIGITS[Math.floor(k/36)]+DIGITS[k%36];};
const packStrokes = strokes => strokes.map(s=>s.map(([x,y])=>pair(x)+pair(y)).join('')).join('.');
function readStrokes(text) {
  if (typeof text !== 'string' || !/^[0-9a-z.]*$/.test(text)) return [];
  const read = s => parseInt(s,36)/1295;
  return text.slice(0,STROKE_POINTS*6).split('.').map(s=>(s.match(/.{4}/g)||[]).map(p=>[read(p.slice(0,2)),read(p.slice(2))])).filter(s=>s.length);
}

// Thousands of flowers only need a very small picture, so the photo can travel in the link too.
async function tinyPhoto(photo) {
  let best;
  for (const side of [112,96,80,64]) for (const quality of [.62,.45,.3]) {
    const k = side/Math.max(photo.width,photo.height), small = surface(photo.width*k,photo.height*k), c = small.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(photo,0,0,small.width,small.height);
    let url = small.toDataURL('image/webp',quality);
    if (!url.startsWith('data:image/webp')) url = small.toDataURL('image/jpeg',quality);
    const bytes = toBytes(url.slice(url.indexOf(',')+1));
    if (!best || bytes.length < best.length) best = bytes;
    if (bytes.length <= 1500) return bytes;
  }
  return best;
}

async function packGift({note,settings,look,extra,photo}, standard) {
  const g = {v:1,m:look.mode,n:look.name,t:note.title};
  if (look.mood !== 'rose') g.c = look.mood;
  if (note.words) g.w = note.words;
  if (note.author) g.a = note.author;
  if (note.petals.join('\n') !== standard.note.petals.join('\n')) g.p = note.petals;
  if (!note.ask) g.q = 0;
  const s = ['density','size','wind','pace'].map(k=>settings[k]);
  if (s.some((v,i)=>v !== standard.settings[['density','size','wind','pace'][i]]) || !settings.single || !settings.trim) g.s = [...s,+settings.single,+settings.trim];
  if (extra.bpm) g.b = extra.bpm;
  if (extra.secret) g.x = extra.secret;
  if (extra.kiss) g.k = 1;
  if (extra.opens) {g.o = extra.opens; g.y = extra.since || today();}
  if (look.mode === 'moon') g.d = extra.moon;
  if (look.mode === 'voice' && extra.voice) g.e = [extra.voice.levels.map(l=>DIGITS[Math.round(limit(l)*35)]).join(''),Math.round(extra.voice.seconds*10)];
  if (look.mode === 'draw') g.l = packStrokes(extra.strokes);
  const body = await squeeze(new TextEncoder().encode(JSON.stringify(g)),new CompressionStream('deflate-raw'));
  const picture = look.mode === 'photo' && photo ? await tinyPhoto(photo) : new Uint8Array();
  const all = new Uint8Array(2+body.length+picture.length);
  all.set([body.length>>8,body.length&255]);
  all.set(body,2);
  all.set(picture,2+body.length);
  return toText(all);
}

// A link can be typed by anyone, so every field is checked before it is used.
async function unpackGift(text, standard) {
  if (text.length > 60000) throw new Error('Too large');
  const all = toBytes(text), length = all[0]*256+all[1];
  if (all.length < 2+length) throw new Error('Incomplete');
  const g = JSON.parse(new TextDecoder().decode(await squeeze(all.subarray(2,2+length),new DecompressionStream('deflate-raw'),60000)));
  if (!g || g.v !== 1) throw new Error('Unknown version');
  const s = Array.isArray(g.s) ? g.s : [], base = standard.settings;
  const gift = {
    note:{title:plain(g.t,42) || standard.note.title,words:plain(g.w,480),author:plain(g.a,44),ask:g.q !== 0,
      petals:Array.isArray(g.p) ? g.p.slice(0,40).map(p=>plain(p,160)).filter(Boolean) : standard.note.petals},
    settings:{density:between(s[0],15,100,base.density),size:between(s[1],60,155,base.size),wind:between(s[2],0,100,base.wind),
      pace:between(s[3],4,24,base.pace),single:s[4] !== 0,trim:s[5] !== 0},
    look:{mode:SCENES.includes(g.m) ? g.m : 'name',name:plain(g.n,16) || standard.look.name,mood:Object.hasOwn(MOODS,g.c) ? g.c : 'rose'},
    extra:{...standard.extra,bpm:g.b ? between(Math.round(g.b),40,180,0) : 0,secret:plain(g.x,120),kiss:g.k === 1,
      opens:isDay(g.o) ? g.o : '',since:between(g.y,0,1e5,0),moon:isDay(g.d) ? g.d : '',strokes:readStrokes(g.l),voice:null},
  };
  if (Array.isArray(g.e) && /^[0-9a-z]{12,96}$/.test(g.e[0])) {
    gift.extra.voice = {levels:[...g.e[0]].map(c=>DIGITS.indexOf(c)/35),seconds:between(g.e[1]/10,1,8,4)};
  }
  const picture = all.subarray(2+length);
  if (gift.look.mode === 'photo' && picture.length > 60) {
    const type = picture[0] === 255 && picture[1] === 216 ? 'image/jpeg' : 'image/webp';
    gift.photo = await new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([picture],{type}));
    });
  }
  if ({photo:!gift.photo,moon:!gift.extra.moon,voice:!gift.extra.voice,draw:!gift.extra.strokes.length}[gift.look.mode]) gift.look.mode = 'name';
  return gift;
}

/* QR codes, after the ISO 18004 layout. Byte mode, versions 1-40, medium correction where it fits. */
const QR_SIZES = {
  M:{bit:0,words:[0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    blocks:[0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49]},
  L:{bit:1,words:[0,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    blocks:[0,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25]},
};
function qrCapacity(version) {
  let n = (16*version+128)*version+64;
  if (version > 1) {
    const align = Math.floor(version/7)+2;
    n -= (25*align-10)*align-55;
    if (version > 6) n -= 36;
  }
  return n;
}
function qrTimes(x, y) {
  let z = 0;
  for (let i=7;i>=0;i--) {z = z<<1^(z>>>7)*0x11d; z ^= (y>>>i&1)*x;}
  return z;
}
function qrDivisor(degree) {
  const out = Array(degree-1).fill(0).concat(1);
  let root = 1;
  for (let i=0;i<degree;i++) {
    for (let j=0;j<degree;j++) {out[j] = qrTimes(out[j],root); if (j+1<degree) out[j] ^= out[j+1];}
    root = qrTimes(root,2);
  }
  return out;
}
function qrRemainder(data, divisor) {
  const out = divisor.map(()=>0);
  for (const b of data) {
    const factor = b^out.shift();
    out.push(0);
    divisor.forEach((d,i)=>{out[i] ^= qrTimes(d,factor);});
  }
  return out;
}

function qrMatrix(text, largest = 25) {
  const bytes = [...new TextEncoder().encode(text)];
  let level, version;
  const fits = (l,v) => bytes.length*8+4+(v<10?8:16) <= (Math.floor(qrCapacity(v)/8)-l.words[v]*l.blocks[v])*8;
  search: for (const l of [QR_SIZES.M,QR_SIZES.L]) for (let v=1;v<=largest;v++) if (fits(l,v)) {level=l; version=v; break search;}
  if (!version) return null;
  const size = version*4+17, total = Math.floor(qrCapacity(version)/8), blocks = level.blocks[version], ecc = level.words[version];
  const bits = [], push = (value,n) => {for (let i=n-1;i>=0;i--) bits.push(value>>>i&1);};
  push(4,4);
  push(bytes.length,version<10?8:16);
  bytes.forEach(b=>push(b,8));
  const room = (total-ecc*blocks)*8;
  push(0,Math.min(4,room-bits.length));
  push(0,(8-bits.length%8)%8);
  for (let pad=0xec;bits.length<room;pad^=0xec^0x11) push(pad,8);
  const data = [];
  for (let i=0;i<bits.length;i+=8) data.push(parseInt(bits.slice(i,i+8).join(''),2));
  // Split into blocks, add correction bytes and interleave.
  const short = blocks-total%blocks, shortLength = Math.floor(total/blocks), divisor = qrDivisor(ecc), split = [];
  for (let i=0,k=0;i<blocks;i++) {
    const part = data.slice(k,k+shortLength-ecc+(i<short?0:1));
    k += part.length;
    const check = qrRemainder(part,divisor);
    if (i<short) part.push(0);
    split.push(part.concat(check));
  }
  const words = [];
  for (let i=0;i<split[0].length;i++) split.forEach((block,j)=>{if (i !== shortLength-ecc || j >= short) words.push(block[i]);});

  const cells = Array.from({length:size},()=>Array(size).fill(false)), fixed = cells.map(row=>row.slice());
  const set = (x,y,dark) => {cells[y][x] = Boolean(dark); fixed[y][x] = true;};
  const format = mask => {
    const value = level.bit<<3|mask;
    let rem = value;
    for (let i=0;i<10;i++) rem = rem<<1^(rem>>>9)*0x537;
    const code = (value<<10|rem)^0x5412, bit = i => code>>>i&1;
    for (let i=0;i<=5;i++) set(8,i,bit(i));
    set(8,7,bit(6)); set(8,8,bit(7)); set(7,8,bit(8));
    for (let i=9;i<15;i++) set(14-i,8,bit(i));
    for (let i=0;i<8;i++) set(size-1-i,8,bit(i));
    for (let i=8;i<15;i++) set(8,size-15+i,bit(i));
    set(8,size-8,true);
  };
  for (let i=0;i<size;i++) {set(6,i,i%2===0); set(i,6,i%2===0);}
  for (const [cx,cy] of [[3,3],[size-4,3],[3,size-4]]) for (let dy=-4;dy<=4;dy++) for (let dx=-4;dx<=4;dx++) {
    const d = Math.max(Math.abs(dx),Math.abs(dy)), x = cx+dx, y = cy+dy;
    if (x>=0 && x<size && y>=0 && y<size) set(x,y,d!==2 && d!==4);
  }
  if (version > 1) {
    const count = Math.floor(version/7)+2, step = version === 32 ? 26 : Math.ceil((size-13)/(count*2-2))*2, spots = [6];
    for (let p=size-7;spots.length<count;p-=step) spots.splice(1,0,p);
    spots.forEach((x,i)=>spots.forEach((y,j)=>{
      if ((i===0&&j===0)||(i===0&&j===count-1)||(i===count-1&&j===0)) return;
      for (let dy=-2;dy<=2;dy++) for (let dx=-2;dx<=2;dx++) set(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
    }));
  }
  format(0);
  if (version >= 7) {
    let rem = version;
    for (let i=0;i<12;i++) rem = rem<<1^(rem>>>11)*0x1f25;
    const code = version<<12|rem;
    for (let i=0;i<18;i++) {const a = size-11+i%3, b = Math.floor(i/3); set(a,b,code>>>i&1); set(b,a,code>>>i&1);}
  }
  let i = 0;
  for (let right=size-1;right>=1;right-=2) {
    if (right === 6) right = 5;
    for (let v=0;v<size;v++) for (let j=0;j<2;j++) {
      const x = right-j, y = (right+1&2) === 0 ? size-1-v : v;
      if (!fixed[y][x] && i<words.length*8) {cells[y][x] = Boolean(words[i>>>3]>>>7-(i&7)&1); i++;}
    }
  }
  const masks = [(x,y)=>(x+y)%2,(x,y)=>y%2,(x,y)=>x%3,(x,y)=>(x+y)%3,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2,
    (x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2];
  const flip = m => cells.forEach((row,y)=>row.forEach((_,x)=>{if (!fixed[y][x] && masks[m](x,y) === 0) row[x] = !row[x];}));
  const penalty = () => {
    let score = 0, dark = 0;
    const line = get => {
      let run = 0, last, history = '';
      for (let k=0;k<size;k++) {
        const v = get(k);
        history += v ? 1 : 0;
        if (v === last) {run++; if (run === 5) score += 3; else if (run > 5) score++;} else {last = v; run = 1;}
      }
      for (const pattern of ['10111010000','00001011101']) for (let k=history.indexOf(pattern);k>=0;k=history.indexOf(pattern,k+1)) score += 40;
    };
    for (let k=0;k<size;k++) {line(x=>cells[k][x]); line(y=>cells[y][k]);}
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      if (cells[y][x]) dark++;
      if (x && y && cells[y][x] === cells[y-1][x] && cells[y][x] === cells[y][x-1] && cells[y][x] === cells[y-1][x-1]) score += 3;
    }
    return score+Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10;
  };
  let best = 0, lowest = Infinity;
  for (let m=0;m<8;m++) {
    flip(m); format(m);
    const score = penalty();
    if (score < lowest) {lowest = score; best = m;}
    flip(m);
  }
  flip(best);
  format(best);
  return cells;
}

// Dark petals on cream keep enough contrast for a phone camera to read the bouquet.
function paintCode(text, caption, line) {
  const cells = qrMatrix(text);
  if (!cells) return null;
  const n = cells.length, step = Math.max(10,Math.floor(1040/n)), edge = step*5, side = (n+10)*step;
  const canvas = surface(side,side+step*4+110), ctx = canvas.getContext('2d'), rand = randomSequence(n*31);
  ctx.fillStyle = '#fff8f2';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  const tones = ['#7a1238','#8d1b49','#5d1a50','#9c1c3c','#6b1645','#84123a'];
  const corner = (x,y) => (x<7&&y<7)||(x>=n-7&&y<7)||(x<7&&y>=n-7);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    if (!cells[y][x] || corner(x,y)) continue;
    const cx = edge+(x+.5)*step, cy = edge+(y+.5)*step, turn = rand()*TAU, r = step*.29;
    ctx.fillStyle = tones[Math.floor(rand()*tones.length)];
    ctx.beginPath();
    for (let k=0;k<5;k++) {
      const a = turn+k*TAU/5, px = cx+Math.cos(a)*step*.27, py = cy+Math.sin(a)*step*.27;
      ctx.moveTo(px+r,py);
      ctx.arc(px,py,r,0,TAU);
    }
    ctx.moveTo(cx+step*.42,cy);
    ctx.arc(cx,cy,step*.42,0,TAU);
    ctx.fill();
    ctx.fillStyle = '#b8506b';
    ctx.beginPath();
    ctx.arc(cx,cy,step*.13,0,TAU);
    ctx.fill();
  }
  for (const [x,y] of [[0,0],[n-7,0],[0,n-7]]) {
    const px = edge+x*step, py = edge+y*step;
    ctx.fillStyle = '#7a1238';
    ctx.beginPath();
    // Rounder corners than this look prettier but stop some cameras from finding the code.
    ctx.roundRect(px,py,step*7,step*7,step*.76);
    ctx.roundRect(px+step,py+step,step*5,step*5,step*.48);
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.roundRect(px+step*2,py+step*2,step*3,step*3,step*.38);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7a1238';
  ctx.font = 'italic 500 '+Math.min(62,side*.06)+'px Cormorant, Georgia, serif';
  ctx.fillText(caption,side/2,side+step+22,side*.86);
  ctx.font = '500 25px DM Sans, system-ui, sans-serif';
  ctx.fillStyle = '#8a5a6c';
  ctx.fillText(line,side/2,side+step+72,side*.86);
  return canvas;
}
