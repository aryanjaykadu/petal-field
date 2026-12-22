/* A live mirror. Every frame of the camera repaints about 6,000 flowers. */
'use strict';
const MIRROR_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec2 corner;
layout(location=1) in vec4 cell; // position, tile, phase
layout(location=2) in float weight;
uniform sampler2D frame, slow;
uniform vec2 cover, size;
uniform float flip, time, lod;
out vec2 at; out vec3 tint; out float mean;
void main() {
  vec2 uv = (cell.xy-.5)*cover+.5;
  uv.x = mix(uv.x, 1.-uv.x, flip);
  vec3 now = textureLod(frame, uv, lod).rgb;
  float was = dot(texture(slow, uv).rgb, vec3(.33)), is = dot(now, vec3(.33));
  float moved = smoothstep(.07,.34,abs(is-was));
  float angle = cell.w + sin(time*.7+cell.w*3.)*.12 + moved*2.4;
  float grow = (.92+.34*is)*(1.+moved*.75);
  vec2 q = mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*corner*grow;
  vec2 drift = vec2(cos(cell.w*7.),sin(cell.w*7.))*moved*.9;
  gl_Position = vec4((cell.xy*2.-1.)*vec2(1,-1) + (q+drift)*size, 0, 1);
  at = (vec2(mod(cell.z,4.),floor(cell.z/4.)) + corner*vec2(.5,-.5)+.5)/vec2(4,3);
  tint = pow(now, vec3(.92))*1.12;
  mean = weight;
}`;
const MIRROR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; in vec3 tint; in float mean;
uniform sampler2D flowers;
out vec4 color;
void main() {
  vec4 t = texture(flowers, at);
  if (t.a < .02) discard;
  float light = clamp(1.04+(dot(t.rgb/max(t.a,.01),vec3(.45,.4,.15))-mean)*1.5,.42,1.6);
  vec3 c = tint*light+max(0.,light-1.15)*.18;
  color = vec4(c*t.a, t.a);
}`;

class FlowerMirror {
  constructor(canvas, tiles) {
    this.canvas = canvas;
    this.video = document.createElement('video');
    this.video.muted = this.video.playsInline = true;
    this.facing = 'user';
    const gl = this.gl = canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if (!gl) return;
    const program = this.program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,MIRROR_VERTEX],[gl.FRAGMENT_SHADER,MIRROR_FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    this.at = Object.fromEntries(['frame','slow','flowers','cover','size','flip','time','lod'].map(n=>[n,gl.getUniformLocation(program,n)]));
    const sheet = surface(576,432), ctx = sheet.getContext('2d',{willReadFrequently:true});
    this.means = [];
    for (let i=0;i<12;i++) {
      const x = i%4*144, y = Math.floor(i/4)*144;
      ctx.drawImage(tiles[i],x+3,y+3,138,138);
      const p = ctx.getImageData(x,y,144,144).data;
      let sum = 0, weight = 0;
      for (let k=0;k<p.length;k+=4) {sum += (p[k]*.45+p[k+1]*.4+p[k+2]*.15)*p[k+3]; weight += p[k+3];}
      this.means.push(sum/weight/255);
    }
    const texture = (unit,filter) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    };
    texture(0,gl.LINEAR_MIPMAP_LINEAR);
    texture(1,gl.LINEAR);
    texture(2,gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(this.at.frame,0); gl.uniform1i(this.at.slow,1); gl.uniform1i(this.at.flowers,2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    this.corners = gl.createBuffer();
    this.cells = gl.createBuffer();
    this.weights = gl.createBuffer();
    this.memory = surface(80,60);
  }

  async start() {
    this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:this.facing,width:{ideal:640},height:{ideal:480}}});
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    this.memory.getContext('2d').drawImage(this.video,0,0,80,60);
    this.count = 0;
    const loop = now => {
      if (this.stream !== stream) return;
      requestAnimationFrame(loop);
      if (this.video.readyState >= 2) this.draw(now/1000);
    };
    requestAnimationFrame(loop);
  }

  layout(w, h) {
    const gl = this.gl, canvas = this.canvas;
    canvas.width = w; canvas.height = h;
    const step = Math.sqrt(w*h/6200), columns = Math.ceil(w/step)+1, rows = Math.ceil(h/(step*.9))+1;
    const rand = randomSequence(41), cells = [], weights = [];
    for (let j=0;j<rows;j++) for (let i=0;i<columns;i++) cells.push([(i+(j%2)*.5+(rand()-.5)*.5)*step/w,(j+(rand()-.5)*.5)*step*.9/h,Math.floor(rand()*12),rand()*TAU]);
    cells.sort(()=>rand()-.5);
    cells.forEach(c=>weights.push(this.means[c[2]]));
    this.instances = cells.length;
    const bind = (buffer,data,slot,n,every) => {
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot,n,gl.FLOAT,false,0,0);
      gl.vertexAttribDivisor(slot,every);
    };
    bind(this.corners,[-1,-1,1,-1,-1,1,1,1],0,2,0);
    bind(this.cells,cells.flat(),1,4,1);
    bind(this.weights,weights,2,1,1);
    gl.uniform2f(this.at.size,step*.84/w*2,step*.84/h*2);
    gl.viewport(0,0,w,h);
  }

  draw(time) {
    const {gl,video,canvas} = this, dpr = Math.min(devicePixelRatio||1,2);
    const w = Math.round(canvas.clientWidth*dpr), h = Math.round(canvas.clientHeight*dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h || !this.instances) this.layout(w,h);
    const memory = this.memory.getContext('2d');
    memory.globalAlpha = .1;
    memory.drawImage(video,0,0,80,60);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.memory);
    const picture = video.videoWidth/video.videoHeight, view = w/h;
    gl.uniform2f(this.at.cover,Math.min(1,view/picture),Math.min(1,picture/view));
    gl.uniform1f(this.at.flip,this.facing === 'user' ? 1 : 0);
    gl.uniform1f(this.at.time,time);
    gl.uniform1f(this.at.lod,Math.max(0,Math.log2(video.videoWidth/90)));
    gl.clearColor(.04,.03,.06,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,this.instances);
    this.count++;
  }

  // The plain frame behind the flowers, ready to become a portrait.
  capture() {
    const {videoWidth:w,videoHeight:h} = this.video, shot = surface(w,h), ctx = shot.getContext('2d');
    if (this.facing === 'user') {ctx.translate(w,0); ctx.scale(-1,1);}
    ctx.drawImage(this.video,0,0,w,h);
    return shot;
  }

  stop() {
    this.stream?.getTracks().forEach(track=>track.stop());
    this.stream = null;
  }
}
