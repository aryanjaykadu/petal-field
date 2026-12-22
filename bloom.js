/* Two botanical layers share the same camera, wind and touch interactions. */
'use strict';
const TAU = Math.PI * 2;
const limit = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = t => (t = limit(t), t * t * (3 - 2 * t));
const randomSequence = seed => () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);

function surface(width, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function glow(ctx, x, y, radius, color, opacity) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, 'rgba(' + color + ',' + opacity + ')');
  g.addColorStop(.4, 'rgba(' + color + ',' + opacity * .45 + ')');
  g.addColorStop(1, 'rgba(' + color + ',0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function sprite(ctx, img, x, y, size, angle, aspect, alpha) {
  if (size < .3 || alpha <= .002) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(img, -size * .5, -size * aspect * .5, size, size * aspect);
  ctx.restore();
}

function prepareBouquet(image) {
  const layer = surface(image.width, image.height);
  const draw = layer.getContext('2d', {willReadFrequently:true});
  draw.drawImage(image, 0, 0);
  const frame = draw.getImageData(0, 0, layer.width, layer.height);
  const p = frame.data;
  for (let i = 0; i < p.length; i += 4) {
    const level = Math.max(p[i], p[i+1], p[i+2]);
    p[i+3] *= smooth((level - 5) / 22);
  }
  draw.putImageData(frame, 0, 0);
  return layer;
}

function botanicalAtlas(sheet) {
  const flowers = [];
  const w = sheet.width / 4, h = sheet.height / 4;
  for (let i = 0; i < 16; i++) {
    const tile = surface(144);
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet, i % 4 * w + 2, Math.floor(i / 4) * h + 2, w - 4, h - 4, 0, 0, 144, 144);
    // The very edges of a neighboring petal can cross a cell boundary.
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createRadialGradient(72, 72, 63, 72, 72, 73);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(1, '#fff0');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 144, 144);
    flowers.push(tile);
  }
  for (let i = 12; i < 16; i++) {
    const fuzzy = surface(144);
    const f = fuzzy.getContext('2d');
    f.filter = 'blur(7px)';
    f.drawImage(flowers[i], 14, 14, 116, 116);
    flowers.push(fuzzy);
  }
  return flowers;
}

// Preserve the veins, petal edges and pollen centers when tinting with a photograph.
function flowerMasks(atlas) {
  return [0,1,2,3,4,6,8,9,10,11].map((index, k) => {
    const size = 32;
    const temp = surface(size);
    const brush = temp.getContext('2d');
    brush.imageSmoothingQuality = 'high';
    brush.translate(16, 16);
    brush.rotate(k * 2.411);
    brush.drawImage(atlas[index], -16, -16, 32, 32);
    const pixels = brush.getImageData(0, 0, size, size).data;
    const relief = new Float32Array(size * size);
    let sum = 0, weight = 0;
    for (let j = 0; j < relief.length; j++) {
      const n = j * 4;
      relief[j] = pixels[n] * .45 + pixels[n+1] * .4 + pixels[n+2] * .15;
      sum += pixels[n+3] * relief[j];
      weight += pixels[n+3];
    }
    const avg = sum / Math.max(1, weight);
    for (let j = 0; j < relief.length; j++) {
      relief[j] = limit(1.04 + (relief[j] - avg) * .0058, .43, 1.56);
    }
    return {pixels, relief};
  });
}

// Browsers draw many times faster from several small finished bitmaps than from one tall sheet.
function pigmentSheets(cells, masks) {
  for (let i = 0; i < cells.length; i += 512) {
    const group = cells.slice(i, i + 512), page = pigmentSheet(group, masks);
    for (const flower of group) flower.page = page;
  }
}

function pigmentSheet(cells, masks) {
  const columns = 64, step = 34;
  const width = columns * step, height = Math.ceil(cells.length / columns) * step;
  const atlas = window.OffscreenCanvas ? new OffscreenCanvas(width, height) : surface(width, height);
  const ctx = atlas.getContext('2d');
  const layer = ctx.createImageData(atlas.width, atlas.height);
  const dest = layer.data;
  for (let i = 0; i < cells.length; i++) {
    const flower = cells[i];
    const {r,g,b,mask} = flower;
    const {pixels, relief} = masks[mask];
    flower.sx = i % columns * step + 1;
    flower.sy = Math.floor(i / columns) * step + 1;
    for (let row = 0; row < 32; row++) {
      let write = ((flower.sy + row) * atlas.width + flower.sx) * 4;
      for (let j = row * 32; j < (row + 1) * 32; j++, write += 4) {
        const alpha = pixels[j*4 + 3];
        if (!alpha) continue;
        const light = relief[j], shine = Math.max(0, light - 1.15) * 45;
        dest[write] = r * light + shine;
        dest[write+1] = g * light + shine;
        dest[write+2] = b * light + shine;
        dest[write+3] = alpha;
      }
    }
  }
  ctx.putImageData(layer, 0, 0);
  return atlas.transferToImageBitmap?.() || atlas;
}

// Each mood sets the night behind the flowers, the rose, and the flowers used to write a name.
const MOODS = {
  rose:{label:'Rosé',blush:'#ffc1d3',base:'#0b0811',glows:['106,33,64','78,43,112','153,40,65'],tiles:[4,0,2,10,4,6,7],
    rose:{deep:[.36,.02,.10],mid:[.86,.16,.33],light:[1,.62,.70]}},
  moon:{label:'Moonlight',blush:'#cfd0ff',base:'#070a14',glows:['36,49,112','74,52,128','58,82,150'],tiles:[3,9,8,1,9,3],
    rose:{deep:[.26,.22,.48],mid:[.60,.60,.90],light:[.90,.90,1]}},
  ember:{label:'Ember',blush:'#ffc9a3',base:'#100706',glows:['118,34,22','110,58,22','150,44,24'],tiles:[11,5,6,5,7,11],
    rose:{deep:[.26,.0,.02],mid:[.74,.05,.06],light:[1,.42,.25]}},
  sakura:{label:'Sakura',blush:'#ffd9e4',base:'#100b12',glows:['116,62,84','92,70,104','140,84,100'],tiles:[10,0,4,1,10,10],
    rose:{deep:[.62,.22,.34],mid:[.98,.66,.74],light:[1,.93,.93]}},
};
const NAME_FONT = '500 200px Cormorant, Georgia, serif';
function drawName(ctx, name) {
  ctx.font = NAME_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '10px';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.fillText(name,0,0);
  ctx.strokeText(name,0,0);
}

// Lips in a 200 by 108 box, for cards sealed with a kiss.
const LIPS = 'M4 50C30 40 55 6 78 6 90 6 96 15 100 18 104 15 110 6 122 6 145 6 170 40 196 50 160 45 130 43 100 49 70 43 40 45 4 50ZM12 57C40 53 70 53 100 58 130 53 160 53 188 57 170 88 135 103 100 103 65 103 30 88 12 57Z';
const RATIOS = {heart:1.14,rose:1.14,lips:200/108,draw:1,voice:1};
const STROKE_POINTS = 700;

class FlowerScene {
  constructor(canvas, settings, onBloom) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha:false});
    this.settings = settings;
    this.onBloom = onBloom;
    this.mode = 'rose';
    this.name = '';
    this.mood = MOODS.rose;
    this.extra = {bpm:0,secret:'',strokes:[],voice:null};
    this.gust = 0;
    this.breath = 0;
    this.touches = new Map();
    this.together = 0;
    this.drawing = false;
    this.pulses = [];
    this.sparks = [];
    this.motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    this.cursor = {x:0, y:0, tx:0, ty:0, force:0, active:false};
    this.last = 0;
    this.time = 0;
    this.started = -100;
    this.windTime = 0;
    this.holdStart = null;
    this.reveal = 0;
    this.resize();
    const track = e => {
      const p = this.cursor;
      const rect = canvas.getBoundingClientRect();
      p.tx = e.clientX - rect.left;
      p.ty = e.clientY - rect.top;
      if (!p.active) {p.x = p.tx; p.y = p.ty;}
      p.active = true;
      if (this.touches.has(e.pointerId)) {
        const old = this.touches.get(e.pointerId);
        const speed = Math.hypot(p.tx-old.x,p.ty-old.y)/Math.max(8,e.timeStamp-old.at);
        this.touches.set(e.pointerId,{x:p.tx,y:p.ty,at:e.timeStamp});
        if (this.drawing) this.extendStroke(p.tx,p.ty);
        else if (speed > 1.5 && this.touches.size === 1 && (this.mode !== 'rose' || this.extra.secret)) {
          // A hard swipe is a breath of wind for anyone without a microphone.
          this.breath = Math.min(1.2,this.breath+speed*.1);
          this.holdStart = this.time;
        }
      }
    };
    canvas.addEventListener('pointermove', track);
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      track(e);
      this.touches.set(e.pointerId,{x:this.cursor.tx,y:this.cursor.ty,at:e.timeStamp});
      if (this.drawing) {
        this.extra.strokes.push([]);
        this.extendStroke(this.cursor.tx,this.cursor.ty);
        return;
      }
      this.holdStart = this.time;
      this.pulse(this.cursor.tx, this.cursor.ty);
    });
    for (const event of ['pointerleave','pointercancel','pointerup']) {
      canvas.addEventListener(event, e => {
        this.holdStart = null;
        this.touches.delete(e.pointerId);
        if (e.pointerType !== 'mouse' || event !== 'pointerup') this.cursor.active = false;
      });
    }
    window.addEventListener('blur', () => { this.cursor.active = false; this.holdStart = null; });
    this.request = this.frame.bind(this);
    requestAnimationFrame(this.request);
  }

  init(heart, atlas) {
    this.heart = heart ? prepareBouquet(heart) : null;
    this.tiles = botanicalAtlas(atlas);
    this.masks = flowerMasks(this.tiles);
    this.setScene(this.mode, null, false);
  }

  // mode is rose, name, heart, photo, moon, voice, draw or lips. The rose itself is drawn by rose.js above this canvas.
  setScene(mode, photo = null, animate = true) {
    this.mode = mode;
    this.photo = mode === 'photo' || mode === 'moon' ? photo : null;
    this.gust = this.breath = 0;
    this.unveiled = this.clearing = false;
    this.reveal = 0;
    this.holdStart = null;
    this.canvas.setAttribute('aria-label', ({photo:'Your photo made of tiny flowers.',name:this.name + ' written in flowers.',rose:'A rose in bloom.',heart:'A heart woven from rose, peach and lavender flowers.',moon:'A moon made of flowers.',voice:'A voice drawn as a flower.',draw:'A drawing planted in flowers.',lips:'Lips made of flowers.'}[mode]) + ' Brush to scatter or tap to bloom.');
    this.resize();
    if (animate) this.rebloom();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.dpr = Math.min(devicePixelRatio || 1, 2.4, Math.sqrt(5000000 / (this.w * this.h)));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    const area = document.querySelector('#artbox').getBoundingClientRect();
    const caption = document.querySelector('#caption').getBoundingClientRect();
    let ratio = this.photo ? this.photo.width / this.photo.height : RATIOS[this.mode] || 1.14;
    if (this.mode === 'name') {
      this.ctx.save();
      this.ctx.font = NAME_FONT;
      this.ctx.letterSpacing = '10px';
      const m = this.ctx.measureText(this.name);
      this.ctx.restore();
      this.ink = {width:m.actualBoundingBoxRight + m.actualBoundingBoxLeft + 40,
        up:m.actualBoundingBoxAscent + 14, height:m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + 28};
      ratio = this.ink.width / this.ink.height;
    }
    const availableH = Math.max(60, Math.min(area.height, caption.height ? caption.top - area.top - 14 : area.height));
    const availableW = Math.min(area.width, this.mode !== 'heart' ? this.w * .84 : this.w * .77 + 62);
    const width = Math.min(availableW, availableH * ratio);
    const height = width / ratio;
    const centerY = area.top + availableH * (this.w <= 620 && availableH > height ? .55 : .5);
    const centerX = area.left + area.width / 2;
    this.box = {left:centerX-width/2, top:centerY - height / 2, width, height, x:centerX, y:centerY};
    this.background();
    if (this.tiles) this.rebuild();
  }

  background() {
    const {w,h,box} = this;
    const rand = randomSequence(3045);
    const bg = this.back = surface(this.canvas.width, this.canvas.height);
    const ctx = bg.getContext('2d');
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = this.mood.base;
    ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.translate(w*.5, box.y);
    ctx.scale(Math.max(w * .65, box.width), Math.max(h * .65, box.height));
    glow(ctx, -.12, -.04, .95, this.mood.glows[0], .54);
    glow(ctx, .25, 0, .75, this.mood.glows[1], .36);
    glow(ctx, -.23, -.11, .52, this.mood.glows[2], .32);
    ctx.restore();
    const area = w * h;
    for (let i=0; i<Math.min(3200, area/440); i++) {
      const x = rand()*w, y = rand()*h;
      const r = .2 + Math.pow(rand(), 6)*1.08;
      ctx.fillStyle = 'rgba(255,218,213,' + (.07 + rand()**3*.5) + ')';
      ctx.beginPath();
      ctx.arc(x,y,r,0,TAU);
      ctx.fill();
      if (r > 1.14) glow(ctx,x,y,5+rand()*9,'255,133,161',.16);
    }
    this.lights = [];
    for (let i=0;i<Math.max(45, Math.min(185, area / 5700));i++) {
      const x = rand() * w, y = rand() * h;
      this.lights.push({x, y, r:.45 + rand()**4 * 1.45, phase:rand()*TAU, star:i%13 === 0});
    }
    this.drifters = [];
    const spread = Math.min(1.2, w / 1000 + .3);
    for (let i=0;i<Math.min(92, Math.max(32, area/15000));i++) {
      const depth = rand();
      const left = i % 2 === 0;
      const x = (left ? .5 - rand()*.56 : .5 + rand()*.56) * w;
      const y = rand() * h;
      const far = Math.abs(x - w*.5) > box.width*.41;
      const front = depth > .85 && far;
      this.drifters.push({x,y,spin:rand()*TAU,phase:rand()*TAU,
        scale:(front ? 35 + rand()*50 : 5 + depth**2*28) * spread,
        alpha:front ? .32 + rand()*.42 : .26 + .58*depth,
        index:12 + (i%4) + (front ? 4 : 0),speed:.3+rand()*.65});
    }
  }

  rebuild() {
    this.cells = [];
    this.border = [];
    const {width,height,left,top,x:cx,y:cy} = this.box;
    if (this.photo) {
      // The density is independent of device pixel ratio, so a card stays detailed on phones.
      const target = Math.min(16400, 950 + this.settings.density ** 1.97 * 1.74);
      const gap = Math.sqrt(width * height / target);
      const rows = limit(Math.round(height/gap),1,1800);
      const cols = limit(Math.round(width/gap),1,1800);
      const sample = surface(Math.min(1850,cols*4), Math.min(1850,rows*4));
      const draw = sample.getContext('2d');
      draw.imageSmoothingQuality = 'high';
      draw.drawImage(this.photo,0,0,sample.width,sample.height);
      const colors = draw.getImageData(0,0,sample.width,sample.height).data;
      const rand = randomSequence(9332);
      for (let j=0;j<rows;j++) {
        for (let i=0;i<cols;i++) {
          const u = (i + .5 + (rand()-.5)*.64 + (j%2-.5)*.34) / cols;
          const v = (j + .5 + (rand()-.5)*.62) / rows;
          const sampleId = 4 * (Math.floor(v*sample.height)*sample.width + Math.floor(u*sample.width));
          if (colors[sampleId+3] < 16) continue;
          const x = left + width*u, y = top + height*v;
          const edge = Math.min(u*cols, (1-u)*cols, v*rows, (1-v)*rows);
          const brightness = Math.max(colors[sampleId],colors[sampleId+1],colors[sampleId+2]);
          const depth = (.56+.44*smooth(brightness/38)) * colors[sampleId+3]/255;
          this.cells.push({x, y, r:colors[sampleId],g:colors[sampleId+1],b:colors[sampleId+2],
            alpha:depth * (.16+.84*smooth(edge/3.7)),
            mask:Math.floor(rand()*this.masks.length), size:gap*(1.2+rand()*.61),
            phase:rand()*TAU, delay:Math.hypot(u-.5,v-.5)*.9+rand()*.19,
            order:Math.hypot(u-.5,(v-.5)*1.1)+rand()*.22});
        }
      }
      pigmentSheets(this.cells, this.masks);
      this.gap = gap;
      // Taper the perimeter into loose blossoms with two small, asymmetric sprays.
      const base = Math.min(width,height);
      const colorsAtCorners = [[0,4,10,1,6,2],[9,3,10,8,0,1]];
      for (let n=0;n<200;n++) {
        const corner = n % 2;
        const side = rand() > .52;
        const along = Math.pow(rand(),2.6);
        const away = (rand()-.53)*(.027 + .10*(1-along)**3);
        const u = side ? along : away, v = side ? away : along;
        const x = left + (corner ? 1-u : u)*width;
        const y = top + (corner ? 1-v : v)*height;
        const prominence = (1-along)**3;
        this.border.push({x,y,size:base*(.009+rand()**3*(.009+.057*prominence)),
          phase:rand()*TAU, alpha:.38+rand()*.61, tile:colorsAtCorners[corner][Math.floor(rand()*6)]});
      }
      this.border.sort((a,b)=>a.size-b.size);
    } else if (this.mode === 'name' && this.name) {
      const ink = this.ink, scale = 600/ink.width;
      const small = surface(600, ink.height*scale);
      const ctx = small.getContext('2d', {willReadFrequently:true});
      ctx.scale(scale,scale);
      ctx.translate(ink.width/2, ink.up);
      drawName(ctx, this.name);
      this.plant(small, height/200, this.mood.tiles, (u,v,r)=>u+r*.07);
    } else if (this.mode === 'lips') {
      const small = surface(400,216);
      const ctx = small.getContext('2d', {willReadFrequently:true});
      ctx.scale(2,2);
      ctx.fill(new Path2D(LIPS));
      this.plant(small, height/150, [11,7,2,11,6], (u,v,r)=>Math.abs(u-.5)+r*.2);
    } else if (this.mode === 'draw') {
      this.planted = 0;
      this.extra.strokes.forEach((points,i)=>points.forEach((_,j)=>this.plantStroke(points,j,i)));
    } else if (this.mode === 'voice' && this.extra.voice) {
      this.plantVoice(this.extra.voice.levels);
    } else if (this.mode === 'heart' && this.heart) {
      const small = surface(240);
      const ctx = small.getContext('2d');
      ctx.drawImage(this.heart,0,0,240,240);
      const data = ctx.getImageData(0,0,240,240).data;
      const rand = randomSequence(303);
      // Follow the actual outline, so small flowers can trail off the bouquet.
      for (let i=0; i<4200; i++) {
        const u=rand(), v=rand();
        const ix=Math.floor(u*240), iy=Math.floor(v*240);
        const offset=(iy*240+ix)*4;
        if (data[offset+3]<180) continue;
        const atEdge = ix<4 || ix>235 || iy<4 || iy>235 || [4,-4,960,-960].some(d=>data[offset+3+d*4]<50);
        const pick = rand();
        if (!atEdge && (pick > .21 || Math.max(data[offset],data[offset+1],data[offset+2])>195)) continue;
        const choices = u<.32 ? [2,0,7,10,11,6] : u>.65 ? [8,3,9,10,9,0] : [4,0,5,1,10,6];
        const tile = choices[Math.floor(rand()*choices.length)];
        const spill = atEdge ? rand()**2.9*.29 : 0;
        const x = cx + (u-.5)*width*(1+spill) + spill*width*(rand()-.5)*.65;
        const y = cy + (v-.5)*height*(1+spill*.65) + spill*height*(rand()-.5)*.6;
        const size = width * (atEdge ? .004+rand()**2*.028 : .009+rand()**2*.039);
        this.cells.push({x,y,size,tile,edge:atEdge,phase:rand()*TAU,alpha:.52+rand()*.48,
          delay:Math.hypot(u-.5,v-.5)*.89+rand()*.18,rank:rand(),u,v,order:1-v+rand()*.16});
      }
      this.mask = surface(256);
      this.layer = surface(720);
    }
    // Turn the growth order into an even 0-1 sequence, so no flower arrives with another.
    this.queue = [...this.cells].sort((a,b)=>a.order-b.order);
    // A voice keeps its own timing, so each petal opens on the sound that made it.
    if (this.mode !== 'voice') this.queue.forEach((f,i)=>{f.order = i/this.queue.length;});
    this.landed = 0;
  }

  // Fill any painted shape with flowers. grow turns a position into its place in the queue.
  plant(small, unit, tiles, grow) {
    const {width,height,left,top} = this.box;
    const data = small.getContext('2d').getImageData(0,0,small.width,small.height).data;
    const rand = randomSequence(515);
    const gap = Math.max(unit*5.6, 2.1);
    const add = (x,y,size,edge) => this.cells.push({x:left+x,y:top+y,size,edge,tile:tiles[Math.floor(rand()*tiles.length)],
      phase:rand()*TAU, alpha:.86+rand()*.14, rank:edge ? .3+rand()*.7 : rand()*.55,
      delay:x/width*.7+rand()*.12, order:grow(x/width,y/height,rand())});
    for (let y=0;y<height;y+=gap) for (let x=0;x<width;x+=gap) {
      const px = x+(rand()-.5)*gap, py = y+(rand()-.5)*gap;
      const ix = Math.floor(px/width*small.width), iy = Math.floor(py/height*small.height);
      if (ix<0 || iy<0 || ix>=small.width || iy>=small.height || data[(iy*small.width+ix)*4+3]<130) continue;
      add(px, py, unit*(8+rand()**2*9), false);
      // A few larger heads and stray buds keep the shape from looking stamped.
      if (rand()<.045) add(px, py, unit*(19+rand()*11), false);
      if (rand()<.05) add(px+(rand()-.5)*unit*34, py+(rand()-.5)*unit*34, unit*(3+rand()*5), true);
    }
    this.cells.sort((a,b)=>a.size-b.size);
  }

  // Each stroke is a list of [x, y] between 0 and 1, so a drawing fits any screen.
  extendStroke(x, y) {
    const strokes = this.extra.strokes, points = strokes[strokes.length-1];
    if (!points || strokes.reduce((n,s)=>n+s.length,0) >= STROKE_POINTS) return;
    const {left,top,width,height} = this.box;
    const point = [(x-left)/width,(y-top)/height];
    if (point.some(v=>v<0 || v>1)) {
      // Leaving the paper lifts the brush. Coming back starts a new stroke.
      if (points.length) strokes.push([]);
      return;
    }
    const last = points[points.length-1];
    if (last && Math.hypot(point[0]-last[0],point[1]-last[1]) < .012) return;
    points.push(point);
    this.plantStroke(points,points.length-1,strokes.length-1,this.time);
  }

  plantStroke(points, index, seed, born) {
    const {left,top,width,height} = this.box;
    const rand = randomSequence(seed*977+index*131+7);
    const [bx,by] = points[index], [ax,ay] = points[Math.max(0,index-1)];
    const steps = Math.max(1,Math.round(Math.hypot((bx-ax)*width,(by-ay)*height)/(width*.013)));
    for (let i=1;i<=steps;i++) {
      const t = i/steps, bud = rand()<.22, spread = width*(bud ? .05 : .014);
      this.cells.push({x:left+(ax+(bx-ax)*t)*width+(rand()-.5)*spread,y:top+(ay+(by-ay)*t)*height+(rand()-.5)*spread,
        size:width*(bud ? .009+rand()*.012 : .026+rand()**2*.034),tile:this.mood.tiles[Math.floor(rand()*this.mood.tiles.length)],
        phase:rand()*TAU,alpha:.88+rand()*.12,delay:rand()*.6,order:this.planted++,born});
    }
  }

  // Time runs clockwise from the top. The louder the moment, the longer its petal.
  plantVoice(levels) {
    const {width,x:cx,y:cy} = this.box;
    const rand = randomSequence(88), tiles = this.mood.tiles, R = width/2;
    levels.forEach((level,i) => {
      const angle = (i/levels.length-.25)*TAU, reach = R*(.3+.66*level);
      for (let r=R*.19;r<reach;) {
        const k = r/R, size = width*(.016+.052*k)*(.8+rand()*.5);
        this.cells.push({x:cx+Math.cos(angle+(rand()-.5)*.05)*r,y:cy+Math.sin(angle+(rand()-.5)*.05)*r,size,
          tile:tiles[Math.floor((k*1.5+rand()*.5)*tiles.length)%tiles.length],phase:rand()*TAU,alpha:.86+rand()*.14,
          delay:i/levels.length*.8,order:.03+i/levels.length+k*.02});
        r += size*.62;
      }
    });
    for (let i=0;i<70;i++) {
      const a = i*2.39996, r = Math.sqrt(i/70)*R*.18;
      this.cells.push({x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r,size:width*.034,tile:i%3 ? 1 : 5,phase:a,alpha:1,delay:0,order:i*.0004});
    }
  }

  // Two quick swells, like a real heartbeat.
  beat() {
    if (!this.extra.bpm || this.motionQuery.matches) return 1;
    const p = this.time*this.extra.bpm/60%1;
    return 1+.05*Math.exp(-(((p-.1)/.055)**2))+.028*Math.exp(-(((p-.33)/.07)**2));
  }

  // The hidden line, set as large as the space behind the flowers allows.
  writeSecret(ctx, opacity) {
    const {x,y,width,height} = this.box, text = this.extra.secret;
    const w = Math.max(width,Math.min(this.w*.86,460)), h = Math.max(height,170);
    let size = Math.min(h*.3,w*.15,92), lines;
    for (;;size*=.93) {
      ctx.font = 'italic 500 '+size+'px Cormorant, Georgia, serif';
      lines = [''];
      for (const word of text.split(/\s+/)) {
        const next = (lines[lines.length-1]+' '+word).trim();
        if (lines[lines.length-1] && ctx.measureText(next).width > w*.94) lines.push(word);
        else lines[lines.length-1] = next;
      }
      const fits = lines.length*size*1.12 < h*.94 && lines.every(line=>ctx.measureText(line).width <= w*.98);
      if (fits || size < 15) break;
    }
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff4f2';
    ctx.shadowColor = 'rgba('+this.mood.glows[2]+',1)';
    ctx.shadowBlur = 34;
    lines.forEach((line,i)=>ctx.fillText(line,x,y+(i-(lines.length-1)/2)*size*1.12));
    ctx.restore();
  }

  // A shower from above, for a shaken phone.
  storm() {
    for (let i=0;i<9;i++) this.spray(this.w*(i+.5)/9,-20-Math.random()*60,12,.8);
  }

  pulse(x,y) {
    if (!this.tiles) return;
    this.pulses.push({t:this.time,x,y});
    if (this.pulses.length>4) this.pulses.shift();
    this.spray(x,y,this.motionQuery.matches ? 3 : 36,1);
    this.onBloom(x/this.w);
  }

  spray(x, y, count, force) {
    const scale = limit(Math.min(this.w,this.h) / 570,.54,1.38);
    for(let i=0;i<count;i++){
      const angle=Math.random()*TAU, speed=(40+Math.random()*245)*force*scale;
      this.sparks.push({x,y,t:this.time,phase:angle,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-47*scale,
        rot:(Math.random()-.5)*6, tile:i%4===0? Math.floor(Math.random()*12):12+(i%4),
        size:(8+Math.random()**2*33)*scale,span:.94+Math.random()*.78});
    }
    if (this.sparks.length>240) this.sparks.splice(0,this.sparks.length-240);
  }

  // Seconds spent placing flowers one at a time, or 0 to open them together.
  get building() {
    if (this.motionQuery.matches) return 0;
    if (this.mode === 'lips') return 2.4;
    if (this.mode === 'voice') return this.extra.voice?.seconds || 4;
    return this.settings.single ? this.settings.pace : 0;
  }

  rebloom() {
    this.started = this.time;
    this.landed = 0;
    this.gust = this.breath = 0;
    this.unveiled = false;
    for (const f of this.cells) f.born = undefined;
    this.mask?.getContext('2d').clearRect(0,0,256,256);
    this.pulses.length = 0;
    this.cursor.active = false;
    this.holdStart = null;
    if (!this.motionQuery.matches && (!this.building || this.mode === 'rose')) this.spray(this.box.x,this.box.y,95,1.72);
  }

  frame(now) {
    requestAnimationFrame(this.request);
    if (document.hidden || this.paused || now-this.last < 1000/50) return;
    const dt = Math.min(.06, (now-this.last)*.001);
    this.last = now;
    this.time += dt;
    const holding = this.photo && this.holdStart !== null && this.time-this.holdStart>.24;
    this.reveal += ((holding?1:0)-this.reveal)*(1-Math.exp(-dt*(holding?4.5:6)));
    const p = this.cursor;
    const dist = Math.hypot(p.x-p.tx,p.y-p.ty);
    p.x += (p.tx-p.x)*(1-Math.exp(-dt*22));
    p.y += (p.ty-p.y)*(1-Math.exp(-dt*22));
    p.force += ((p.active?1:0)-p.force)*(1-Math.exp(-dt*8));
    if (p.active && dist > 6 && !this.motionQuery.matches && this.tiles) {
      this.spray(p.x,p.y,Math.min(3,Math.ceil(dist/30)),.28);
    }
    this.breath *= Math.exp(-dt*3.2);
    if (this.breath > .12) {
      this.gust = Math.min(1,this.gust+dt*this.breath*.85);
      if (!this.motionQuery.matches) this.spray(this.box.x+(Math.random()-.5)*this.box.width,this.box.y+(Math.random()-.5)*this.box.height,2,.7);
    } else if (this.clearing || (this.extra.secret && this.gust > .45)) this.gust = Math.min(1,this.gust+dt*.6);
    else this.gust = Math.max(0,this.gust-dt*.4);
    if (this.gust === 1 && this.extra.secret && !this.unveiled && this.mode !== 'lips') {this.unveiled = true; this.onSecret?.();}
    if (this.extra.bpm) {
      const turn = Math.floor(this.time*this.extra.bpm/60);
      if (turn !== this.turn) {this.turn = turn; this.onBeat?.();}
    }
    if (this.touches.size === 2 && !this.drawing) {
      // Two fingers, or two people, join with a stream of petals.
      const [a,b] = [...this.touches.values()];
      const t = Math.random();
      this.spray(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,this.motionQuery.matches ? 1 : 3,.22);
      const before = this.together;
      this.together += dt;
      if (before < 2 && this.together >= 2) {this.onTogether?.((a.x+b.x)/2,(a.y+b.y)/2);}
    } else this.together = 0;
    this.windTime += this.motionQuery.matches ? 0 : dt*this.settings.wind*.021;
    this.pulses = this.pulses.filter(wave => this.time-wave.t < 1.48);
    this.sparks = this.sparks.filter(s => this.time-s.t < s.span);
    this.render();
  }

  // The bouquet photograph appears only where a flower has already landed.
  growHeart(ctx, elapsed, pace, width, height) {
    const mask = this.mask.getContext('2d');
    while (this.landed < this.queue.length) {
      const f = this.queue[this.landed];
      if (elapsed < pace*f.order**.45 + .45) break;
      glow(mask, f.u*256, f.v*256, 17, '255,255,255', 1);
      this.landed++;
    }
    const layer = this.layer.getContext('2d');
    layer.globalCompositeOperation = 'source-over';
    layer.clearRect(0,0,720,720);
    layer.drawImage(this.heart,0,0,720,720);
    layer.globalCompositeOperation = 'destination-in';
    layer.drawImage(this.mask,0,0,720,720);
    ctx.drawImage(this.layer,-width/2,-height/2,width,height);
  }

  sky(ctx) {
    const t = this.windTime;
    const {width, left, top, height} = this.box;
    ctx.drawImage(this.back,0,0,this.w,this.h);
    for (const dot of this.lights) {
      const x=dot.x+Math.sin(t*.25+dot.phase)*7, y=dot.y+Math.cos(t*.39+dot.phase)*10;
      const opacity = .46 + .37*Math.sin(t*1.3 + dot.phase);
      const r=dot.r;
      ctx.globalAlpha=opacity;
      ctx.fillStyle = '#ffdfc9';
      ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
      if (dot.star || r>1.3) {
        glow(ctx,x,y,13*r,'255,144,158',.35);
        if(dot.star) {
          const d=3+r*3;
          ctx.fillStyle = '#ffe8d9';
          ctx.beginPath();ctx.moveTo(x,y-d*1.4);
          ctx.quadraticCurveTo(x+.4,y-.4,x+d,y);
          ctx.quadraticCurveTo(x+.4,y+.4,x,y+d*1.4);
          ctx.quadraticCurveTo(x-.4,y+.4,x-d,y);
          ctx.quadraticCurveTo(x-.4,y-.4,x,y-d*1.4);ctx.fill();
        }
      }
    }
    ctx.globalAlpha=1;
    if (!this.tiles) return;
    for (const f of this.drifters) {
      const a = f.phase + t * f.speed;
      let x = f.x + 27*Math.sin(a*.48);
      let y = ((f.y+60 + t*f.speed*12)%(this.h+120))-60;
      const dx=x-this.cursor.x,dy=y-this.cursor.y;
      const push = this.cursor.force * Math.max(0,1-Math.hypot(dx,dy)/155);
      x+=push*dx*.5;y+=push*dy*.5;
      const inArt = x>left && x<left+width && y>top && y<top+height;
      const quiet = y>this.h*.75 || y<80;
      sprite(ctx,this.tiles[f.index],x,y,f.scale,f.spin+a*.39,.27+.58*Math.abs(Math.cos(a*.71)),
        f.alpha*(inArt?.42:quiet?.5:1));
    }
  }

  render() {
    const ctx = this.ctx;
    const p=this.cursor;
    const {x:cx, y:cy, width, height, left, top} = this.box;
    const calm = this.motionQuery.matches;
    const elapsed = (this.time-this.started)*(calm?5:1);
    const t = this.windTime;
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    this.sky(ctx);
    if (!this.tiles) return;
    const beat = this.beat();
    if (beat !== 1) {ctx.translate(cx,cy); ctx.scale(beat,beat); ctx.translate(-cx,-cy);}
    const gust = this.gust, cover = 1-smooth(gust*1.7);
    const curve = this.mode === 'voice' ? 1 : .45;
    const radius = limit(Math.min(width,height)*.23,52,135);
    const influence = p.force * (calm ? .48 : 1);
    const scale = this.settings.size / 100;
    const pace = this.building;
    const settled = elapsed > (pace ? pace+.8 : 1.6);
    const rise = pace ? smooth((elapsed/pace - .55)/.5) : smooth((elapsed - .12)/.88);
    if (this.mode === 'name' && this.name) {
      // Soft colour behind the letters keeps them readable between the flowers.
      ctx.save();
      ctx.translate(cx,top+this.ink.up*height/this.ink.height);
      ctx.scale(width/this.ink.width,width/this.ink.width);
      ctx.globalAlpha = .3*rise*cover;
      ctx.fillStyle = ctx.strokeStyle = 'rgb(' + this.mood.glows[2] + ')';
      drawName(ctx,this.name);
      ctx.restore();
    } else if (this.mode === 'heart' && this.heart) {
      // Keep the original botanical detail behind the individual floating heads.
      ctx.save();
      ctx.translate(cx,cy+Math.sin(t*.83)*2);
      const reveal = pace ? 1 : .76 + rise*.24;
      ctx.scale(reveal,reveal);
      if (gust > .02) ctx.globalAlpha = rise*cover;
      else if (pace && elapsed < pace+1.6) this.growHeart(ctx,elapsed,pace,width,height);
      if (gust <= .02) ctx.globalAlpha = pace ? smooth((elapsed-pace)/1.5) : rise;
      ctx.drawImage(this.heart,-width/2,-height/2,width,height);
      ctx.restore();
      if (influence>.01) {
        ctx.save();
        ctx.beginPath();ctx.rect(left,top,width,height);ctx.clip();
        glow(ctx,p.x,p.y,radius*.84,'35,5,30',.85*influence);
        ctx.restore();
      }
    } else if (this.photo) {
      ctx.save();
      // A sparse underpainting connects the individual flowers without a hard frame.
      const margin = Math.min(this.gap*2.4, width*.05, height*.05)*(1-this.reveal);
      ctx.globalAlpha = (.34+.66*this.reveal)*rise*cover;
      ctx.beginPath();ctx.roundRect(left+margin,top+margin,width-margin*2,height-margin*2,margin*3);ctx.clip();
      ctx.drawImage(this.photo,left,top,width,height);
      if (influence>.01 && this.reveal<.99) {
        ctx.beginPath();ctx.arc(p.x,p.y,radius*.69*influence,0,TAU);ctx.clip();
        ctx.globalAlpha=rise*influence*(1-this.reveal);
        ctx.drawImage(this.photo,left,top,width,height);
      }
      ctx.restore();
    }

    if (this.extra.secret && gust > .3 && this.mode !== 'lips') this.writeSecret(ctx,smooth((gust-.3)/.55));

    const boundary = this.settings.density / 100;
    for (const f of this.cells) {
      if (!this.photo && f.rank > boundary) continue;
      const intro = f.born !== undefined ? smooth((this.time-f.born)/.6) : settled ? 1
        : smooth((elapsed - (pace ? pace*f.order**curve : f.delay*.92))/.74);
      if (!intro) continue;
      const breeze = Math.sin(t*1.36 + f.phase + f.y*.008);
      let x = f.x + breeze * f.size * .08;
      let y = f.y + Math.cos(t*1.11+f.phase)*f.size*.065;
      let size = f.size * scale * intro;
      let spin = f.phase + breeze*.14;
      let alpha = f.alpha;
      if (this.photo && this.reveal>.002) {
        const k = smooth(this.reveal*1.43 - f.delay*.55);
        alpha *= 1-k;
        if (!calm) {
          const dx=x-cx, dy=y-cy;
          x+=k*(dx*.52-dy*.29);
          y+=k*(dy*.52+dx*.29);
          size*=1+k*.38;
        }
      }
      if (gust > 0) {
        const k = smooth((gust*1.36-f.phase*1.618%1)/.36);
        if (k >= 1) continue;
        if (!calm) {
          x += k*k*this.w*(.34+.2*Math.sin(f.phase*3));
          y -= k*this.h*(.1+.16*Math.sin(f.phase*5));
          spin += k*5;
        }
        alpha *= 1-k;
      }
      if (intro < 1 && !calm && f.born === undefined) {
        const away = (1-intro)**2;
        const dx=f.x-cx,dy=f.y-cy;
        if (pace) {
          // Drift down on the breeze, open a little too wide, then settle into place.
          x += Math.sin(f.phase+intro*2.5)*54*away;
          y -= (70+50*Math.abs(Math.cos(f.phase)))*away;
          size *= 1+.9*Math.sin(Math.PI*intro);
          spin += away*2.5;
        } else {
        x += (dx*.8-dy*.63+Math.sin(f.phase)*60)*away;
        y += (dy*.8+dx*.63+Math.cos(f.phase)*60)*away;
        spin += away*2.5;
        }
      }
      if (influence>.01 && Math.abs(p.x-x)<radius && Math.abs(p.y-y)<radius) {
        const dx=x-p.x, dy=y-p.y, dist=Math.sqrt(dx*dx + dy*dy);
        if(dist<radius){
          const k=influence*smooth(1-dist/radius);
          const push=k*radius*.66/Math.max(.5,dist);
          x += (dx - dy*.55)*push;
          y += (dy + dx*.55)*push;
          spin+=k*1.5;
          size*=1+k*.6;
          alpha*=1-.92*k*k;
        }
      }
      for (const pulse of this.pulses) {
        const age = (this.time - pulse.t)/1.48;
        const dx=x-pulse.x, dy=y-pulse.y;
        const dist = Math.sqrt(dx*dx+dy*dy);
        const band = Math.abs(dist - age*Math.max(width,height)*1.1);
        if (band > radius*.67) continue;
        const lift = (1-age)*smooth(1-band/(radius*.67))*(calm?.3:1);
        size *= 1+lift*.85;
        const push=lift*radius*.17 / Math.max(1,dist);
        x+=dx*push;
        y+=dy*push;
        spin+=lift*.94;
      }
      if(this.photo){
        ctx.globalAlpha = alpha;
        ctx.drawImage(f.page,f.sx,f.sy,32,32,x-size/2,y-size/2,size,size);
      } else {
        sprite(ctx,this.tiles[f.tile],x,y,size,spin,.92,alpha);
      }
    }
    ctx.globalAlpha=1;
    if (this.mode === 'photo' && this.settings.trim && cover > .01) {
      for (const f of this.border) {
        const bend = Math.sin(t+f.phase);
        sprite(ctx,this.tiles[f.tile],f.x+bend*2,f.y+Math.cos(t+f.phase)*2,f.size*rise,
          f.phase+bend*.11,.92,f.alpha*(1-.75*this.reveal)*cover);
      }
    }
    if (influence>.02) {
      ctx.globalCompositeOperation='screen';
      glow(ctx,p.x,p.y,radius*.88,'255,151,174',.13*influence);
      ctx.globalCompositeOperation='source-over';
    }
    for(const s of this.sparks) {
      const age=this.time-s.t, q=age/s.span;
      const dx=(1-Math.exp(-1.45*age))/.99;
      const x=s.x+s.vx*dx+10*Math.sin(s.phase+age*4);
      const y=s.y+s.vy*dx + (calm?0:78)*age*age;
      const turn=.21+.79*Math.abs(Math.sin(s.phase+age*3.4));
      sprite(ctx,this.tiles[s.tile],x,y,s.size*(1-q*.42),s.phase+age*s.rot,turn,1-smooth((q-.35)/.65));
    }
  }
}
