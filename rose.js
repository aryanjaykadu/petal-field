/* A rose modelled petal by petal. One number, bloom, takes it from bud to open flower. */
'use strict';
const ROSE_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec2 grid;
layout(location=1) in vec4 petal; // azimuth, rank from heart to rim, seed, kind
uniform float bloom, scatter, spin, tilt, breeze;
uniform vec2 center, unit;
out vec3 normal;
out vec2 at;
out float rank, kind, fade, seed;
const float PI = 3.14159265;

vec3 shape(float u, float v) {
  float r = petal.y, s = petal.z;
  if (petal.w > 1.5) {
    float a = u * PI, d = v * 3.4;
    return vec3(.16*sin(d*.9) + cos(a)*.042, .03 - d, .1*sin(d*.7) + sin(a)*.042);
  }
  bool sepal = petal.w > .5;
  float o = smoothstep(0., 1., bloom*1.9 - (1.-r)*.9);
  float size = sepal ? .7 : mix(.72, 1.2, r) * (.95 + .1*s);
  float a0 = mix(.57, sepal ? 1.75 : mix(.2, 1.24, pow(r,.85)) + (s-.5)*.16, o);
  float bend = mix(-1.26, sepal ? .75 : mix(-.62, .32, r), o);
  // Rounded shoulders and a faint notch give each petal its outline.
  float reach = sepal ? 1. : sqrt(1. - .72*u*u*u*u) - .05*exp(-u*u*26.)*r;
  float t = v * reach;
  float rad = .018 + .05*r + size*(cos(a0) - cos(a0+bend*t))/bend;
  // Closed petals spiral over one another; sepals hold the bud from outside.
  rad = max(rad + (1.-o)*(u*.024 + .035*r*sin(PI*t)) + (sepal ? .05 + .07*sin(PI*t) : 0.), .008);
  float y = size*(sin(a0+bend*t) - sin(a0))/bend;
  float w = sepal ? .125*sin(PI*pow(t,.6)*.97+.06) : size*mix(.5,.6,r)*(.2+.8*smoothstep(0.,.62,t));
  float wrap = max(rad*1.12, mix(.012, .13, o));
  float a = clamp(w*u/wrap, -2.5, 2.5);
  float curl = pow(t, 6.) * o * r;
  rad += curl*.07;
  y -= curl*.13;
  y += o*(.25+r)*t*t*t*(.032*sin(u*5.+s*31.) + .014*sin(u*11.+s*17.));
  y += .012*o*r*t*sin(breeze*1.3 + petal.x*2.);
  vec2 q = vec2(cos(a)*wrap + rad - wrap, sin(a)*wrap);
  float c = cos(petal.x), n = sin(petal.x);
  return vec3(q.x*c - q.y*n, y - (sepal ? .03 : 0.), q.x*n + q.y*c);
}
vec3 turn(vec3 p) {
  float c = cos(spin), s = sin(spin);
  p = vec3(p.x*c + p.z*s, p.y, p.z*c - p.x*s);
  c = cos(tilt); s = sin(tilt);
  return vec3(p.x, p.y*c - p.z*s, p.z*c + p.y*s);
}
void main() {
  float e = .012;
  vec3 p = shape(grid.x, grid.y);
  vec3 du = shape(grid.x+e, grid.y) - shape(grid.x-e, grid.y);
  vec3 dv = shape(grid.x, min(1.,grid.y+e)) - shape(grid.x, max(.001,grid.y-e));
  normal = turn(cross(du, dv));
  if (petal.w < .5) {
    float d = scatter*(1.1 + petal.z*2.4);
    p += vec3(cos(petal.x+d*.5)*d, d*.45, sin(petal.x+d*.5)*d);
  }
  p = turn(p);
  float depth = 1./(1. - p.z*.13);
  gl_Position = vec4(center + p.xy*depth*unit, -p.z*.18, 1.);
  at = grid; rank = petal.y; kind = petal.w; seed = petal.z;
  fade = (1.-scatter) * (petal.w > 1.5 ? 1.-smoothstep(.1,.27,grid.y) : 1.);
}`;
const ROSE_FRAGMENT = `#version 300 es
precision highp float;
in vec3 normal;
in vec2 at;
in float rank, kind, fade, seed;
uniform vec3 deep, mid, light;
uniform float bloom;
out vec4 color;
void main() {
  vec3 n = normalize(normal);
  if (n.z < 0.) n = -n;
  vec3 key = normalize(vec3(-.5,.75,.62));
  float diffuse = max(0., dot(n,key)*.72+.28);
  float rim = pow(1.-n.z, 3.);
  float shine = pow(max(0., dot(n, normalize(key+vec3(0,0,1)))), 26.);
  vec3 c;
  if (kind > .5) {
    c = mix(vec3(.10,.19,.12), vec3(.36,.5,.27), at.y*(kind>1.5?.25:.8));
    c = c*(.3+diffuse) + rim*.08;
  } else {
    float v = at.y;
    c = mix(deep, mid, smoothstep(.12,.72,v));
    c = mix(c, light, smoothstep(.58,1.05,v)*(.3+.5*rank) + .1*(seed-.5));
    float vein = sin(at.x*34. + sin(v*9.+seed*20.)*.7)*sin(at.x*13.+seed*9.);
    c *= 1. + vein*.035*smoothstep(.1,.5,v);
    // Light is lost between the folds, then glows through the thin outer edge.
    float hollow = mix(.3, 1., smoothstep(.05,.82,v)) * mix(.72,1.,rank);
    // Shade deepens the colour instead of greying it.
    c = pow(c, vec3(1.+.55*(1.-diffuse)));
    c = c*(.42+diffuse*.84)*hollow;
    c += mid*rim*.3 + light*shine*.17;
    c += light*smoothstep(.95,1.,v)*.09;
  }
  // Roll highlights off gently so pale petals keep their folds.
  float peak = max(c.r, max(c.g, c.b));
  if (peak > .68) c *= (.68 + .32*(1.-exp((.68-peak)/.4)))/peak;
  color = vec4(c*fade, fade);
}`;

class Rose {
  constructor(canvas) {
    this.canvas = canvas;
    this.bloom = 0; this.scatter = 0; this.spin = .4; this.pull = 0; this.time = 0;
    this.visible = false;
    this.wind = () => 0;
    this.beat = () => 1;
    const gl = this.gl = canvas.getContext('webgl2', {alpha:true, antialias:true, premultipliedAlpha:true});
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER,ROSE_VERTEX],[gl.FRAGMENT_SHADER,ROSE_FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {this.gl = null; return;}
    gl.useProgram(program);
    this.at = Object.fromEntries(['bloom','scatter','spin','tilt','breeze','center','unit','deep','mid','light']
      .map(name => [name, gl.getUniformLocation(program, name)]));

    const columns = 28, rows = 30, grid = [], index = [];
    for (let j=0;j<=rows;j++) for (let i=0;i<=columns;i++) grid.push(i/columns*2-1, j/rows);
    for (let j=0;j<rows;j++) for (let i=0;i<columns;i++) {
      const a = j*(columns+1)+i, b = a+columns+1;
      index.push(a,a+1,b, b,a+1,b+1);
    }
    const petals = [], rand = randomSequence(77), count = 38;
    for (let i=0;i<count;i++) petals.push(i*2.39996, (i/(count-1))**.8, rand(), 0);
    for (let i=0;i<5;i++) petals.push(i*TAU/5+.3, 1, rand(), 1);
    petals.push(0,1,0,2);
    this.indices = index.length;
    this.instances = petals.length/4;
    const buffer = (target, data) => {
      gl.bindBuffer(target, gl.createBuffer());
      gl.bufferData(target, data, gl.STATIC_DRAW);
    };
    buffer(gl.ARRAY_BUFFER, new Float32Array(grid));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    buffer(gl.ARRAY_BUFFER, new Float32Array(petals));
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1,4,gl.FLOAT,false,0,0);
    gl.vertexAttribDivisor(1,1);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index));
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    canvas.addEventListener('webglcontextlost', () => {this.gl = null; canvas.hidden = true;});
  }

  tint(colors) { this.colors = colors; }

  show(visible) {
    this.canvas.hidden = !visible;
    if (visible && !this.visible && this.gl) {
      this.last = performance.now();
      this.visible = true;
      const loop = now => {
        if (!this.visible) return;
        requestAnimationFrame(loop);
        if (document.hidden) {this.last = now; return;}
        const dt = Math.min(.06, (now-this.last)/1000);
        this.last = now;
        this.time += dt;
        this.advance(dt);
        const c = this.canvas, dpr = Math.min(devicePixelRatio||1, 2);
        const w = Math.round(c.clientWidth*dpr), h = Math.round(c.clientHeight*dpr);
        if (c.width!==w || c.height!==h) {c.width=w; c.height=h;}
        const area = document.querySelector('#artbox').getBoundingClientRect();
        this.draw(area.left+area.width/2, area.top+area.height/2, Math.min(area.width,area.height), c.clientWidth, c.clientHeight);
      };
      requestAnimationFrame(loop);
    } else this.visible = visible && Boolean(this.gl);
  }

  // Every animation settles, so callers can safely wait on it even if it is replaced.
  play(key, from, to, seconds) {
    this.motion?.done();
    this[key] = from;
    if (!this.gl) {this[key] = to; return Promise.resolve();}
    return new Promise(done => {this.motion = {key,from,to,seconds,age:0,done};});
  }
  open(seconds) { this.scatter = 0; return this.play('bloom',0,1,seconds); }
  release(seconds) { return this.play('scatter',0,1,seconds); }

  advance(dt) {
    this.spin += dt*(.1 + this.pull);
    this.pull *= Math.exp(-dt*2.4);
    const m = this.motion;
    if (!m) return;
    m.age += dt;
    const t = Math.min(1, m.age/m.seconds);
    this[m.key] = m.from + (m.to-m.from)*smooth(t);
    if (t === 1) {this.motion = null; m.done();}
  }

  draw(x, y, size, width, height) {
    const {gl,at} = this;
    if (!gl) return;
    gl.viewport(0,0,this.canvas.width,this.canvas.height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const b = this.bloom, k = smooth(b*1.15);
    const breath = (this.motion || b > .32 ? 1 : 1+.012*Math.sin(this.time*1.9))*this.beat();
    const pixels = size*(.64 + (.35-.64)*k)*breath;
    const tilt = .16 + .82*k;
    const rise = (.42 - .22*k)*pixels;
    gl.uniform1f(at.bloom,b);
    gl.uniform1f(at.scatter,Math.max(this.scatter,this.wind()));
    gl.uniform1f(at.spin,this.spin);
    gl.uniform1f(at.tilt,tilt);
    gl.uniform1f(at.breeze,this.time);
    gl.uniform2f(at.center, x/width*2-1, 1-(y+rise)/height*2);
    gl.uniform2f(at.unit, pixels/width*2, pixels/height*2);
    for (const key of ['deep','mid','light']) gl.uniform3fv(at[key], this.colors[key]);
    gl.drawElementsInstanced(gl.TRIANGLES,this.indices,gl.UNSIGNED_SHORT,0,this.instances);
  }

  // A still for the saved image. The live canvas picks its own size again next frame.
  picture(width, height, x, y, size) {
    if (!this.gl) return null;
    this.canvas.width = width; this.canvas.height = height;
    this.draw(x,y,size,width,height);
    const copy = surface(width,height);
    copy.getContext('2d').drawImage(this.canvas,0,0);
    return copy;
  }
}
