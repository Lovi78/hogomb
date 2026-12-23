// WebGL2 plumbing: programs, targets, and the order of the passes.
import * as S from './shaders.js';
import { Mesh, MAT, STRIDE, rgb } from './mesh.js';
import { MAP, FLOOR } from './world.js';
import { COVER } from './snow.js';
import { TAU, mul, ident, translate, rotX, rotY, rotZ, chain, perspective, ortho, lookAt, norm, qMat, qConj, qRot } from './math.js';

const SHADOW = 2048;
const LACQUER = ['#6d1f1c', '#1f4634', '#4b2c1c', '#1f3150', '#532441', '#26231f'];
export const LENS = 0.935;
export const EYE = [0, 1.32, 4.55];
const LOOK = [0, -0.1, 0], KEY = norm([-0.62, 0.95, 0.62]);

export class Renderer {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }));
    if (!gl) throw new Error('no-webgl2');
    this.canvas = canvas;
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.p = {
      room: this.program(S.FULL_VS, S.ROOM_FS), sky: this.program(S.FULL_VS, S.SKY_FS),
      scene: this.program(S.SCENE_VS, S.SCENE_FS), depth: this.program(S.SCENE_VS, S.DEPTH_FS),
      flake: this.program(S.FLAKE_VS, S.FLAKE_FS), glass: this.program(S.GLASS_VS, S.GLASS_FS), base: this.program(S.BASE_VS, S.BASE_FS),
      down: this.program(S.FULL_VS, S.DOWN_FS), up: this.program(S.FULL_VS, S.UP_FS), final: this.program(S.FULL_VS, S.FINAL_FS),
    };
    this.empty = gl.createVertexArray();
    this.shadowTex = this.texture(SHADOW, SHADOW, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    this.cover = this.texture(COVER, COVER, gl.R16F, gl.RED, gl.FLOAT, null, gl.LINEAR);
    this.site = this.texture(MAP, MAP, gl.RGBA16F, gl.RGBA, gl.FLOAT, null, gl.LINEAR);
    this.glow = this.texture(MAP, MAP, gl.RGBA16F, gl.RGBA, gl.FLOAT, null, gl.LINEAR);
    this.plate = this.texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4), gl.LINEAR);
    this.flakeBuf = gl.createBuffer(); this.flakeVao = this.pointsVao(this.flakeBuf);
    this.smokeBuf = gl.createBuffer(); this.smokeVao = this.pointsVao(this.smokeBuf);
    const ball = new Mesh(); ball.lathe(Array.from({ length: 49 }, (_, i) => { const a = -Math.PI / 2 + (i / 48) * Math.PI; return [Math.max(0, Math.cos(a)), Math.sin(a)]; }), 96, '#ffffff');
    this.ball = this.upload(ball.build());
    this.models = [];
    this.size = [0, 0];
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; }
    return { p, u };
  }
  use(prog, ...sets) { this.gl.useProgram(prog.p); this.cur = prog; for (const s of sets) this.set(s); }
  set(values) {
    const gl = this.gl;
    for (const k in values) {
      const e = this.cur.u[k]; if (!e) continue;
      const [l, t] = e, v = values[k];
      if (t === gl.FLOAT) gl.uniform1f(l, v);
      else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v);
      else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v);
      else if (t === gl.FLOAT_VEC4) gl.uniform4fv(l, v);
      else if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, v);
      else if (t === gl.FLOAT_MAT3) gl.uniformMatrix3fv(l, false, v);
      else gl.uniform1i(l, v);
    }
  }
  bind(unit, tex) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(this.gl.TEXTURE_2D, tex); }
  texture(w, h, internal, format, type, data, filter) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  pointsVao(buf) {
    const gl = this.gl, v = gl.createVertexArray();
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return v;
  }
  upload(data) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer(), B = STRIDE * 4;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [3, 24], [1, 36]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, B, o); });
    gl.bindVertexArray(null);
    return { vao, buf, count: data.length / STRIDE };
  }
  free(m) { if (m) { this.gl.deleteVertexArray(m.vao); this.gl.deleteBuffer(m.buf); } }
  draw(m) { this.gl.bindVertexArray(m.vao); this.gl.drawArrays(this.gl.TRIANGLES, 0, m.count); }
  blit() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  resize(w, h) {
    if (this.size[0] === w && this.size[1] === h) return;
    const gl = this.gl;
    for (const t of this.targets || []) t.drop();
    this.size = [w, h];
    const C = this.hdr ? gl.RGBA16F : gl.RGBA8, T = this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const plain = (tw, th) => {
      const tex = this.texture(tw, th, C, gl.RGBA, T, null, gl.LINEAR), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w: tw, h: th, drop() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); } };
    };
    const multi = () => {
      const fb = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, C, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      return { fb, w, h, drop() { gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); } };
    };
    this.ms = multi(); this.inside = plain(w, h); this.main = plain(w, h); this.mips = [];
    let mw = w, mh = h;
    for (let i = 0; i < 6; i++) { mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); this.mips.push(plain(mw, mh)); }
    this.targets = [this.ms, this.inside, this.main, ...this.mips];
  }
  resolve(from, to) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fb);
    gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  setWorld(world, lacquerIndex) {
    const gl = this.gl;
    this.world = world;
    this.free(this.land); this.models.forEach((m) => this.free(m)); this.free(this.base); this.free(this.key);
    this.land = this.upload(world.mesh); this.models = world.dyn.map((d) => this.upload(d.mesh));
    gl.bindTexture(gl.TEXTURE_2D, this.site); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, MAP, MAP, 0, gl.RGBA, gl.FLOAT, world.site);
    gl.bindTexture(gl.TEXTURE_2D, this.glow); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, MAP, MAP, 0, gl.RGBA, gl.FLOAT, world.glow);
    const { base, key } = pedestal(LACQUER[lacquerIndex % LACQUER.length]);
    this.base = this.upload(base); this.key = this.upload(key);
  }
  /** Engrave the name plate: white on black goes in, brass comes out. */
  setPlate(lines) {
    const c = document.createElement('canvas'), W = (c.width = 1024), H = (c.height = 216), x = c.getContext('2d'), gl = this.gl;
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const face = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif', small = lines[1];
    let s = small ? 104 : 118; do { x.font = `italic ${s}px ${face}`; s -= 4; } while (x.measureText(lines[0]).width > W * 0.84 && s > 30);
    x.fillText(lines[0], W / 2, small ? H * 0.4 : H * 0.53);
    if (small) { x.font = `italic 46px ${face}`; x.fillText(small, W / 2, H * 0.77); }
    gl.bindTexture(gl.TEXTURE_2D, this.plate); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  /** Camera for a w×h picture; s.shift moves the globe up to make room for the panel. */
  camera(w, h, s) {
    const aspect = w / h, need = Math.max(1.27 / (s.room || 1), 1.2 / aspect) / s.zoom, eye = EYE, d = Math.hypot(eye[0] - LOOK[0], eye[1] - LOOK[1], eye[2] - LOOK[2]);
    const proj = perspective(2 * Math.atan(need / d), aspect, 1, 12, 0, s.shift || 0), view = lookAt(eye, LOOK);
    return { proj, view, vp: mul(proj, view), eye };
  }

  render(s, target = null, outW = this.canvas.width, outH = this.canvas.height) {
    const gl = this.gl, { world, snow } = s, mood = world.mood, [w, h] = this.size, P = this.p;
    const cam = this.camera(w, h, s), model = mul(translate(...s.pos), qMat(s.q)), inv = qConj(s.q);
    const eyeL = qRot(inv, [cam.eye[0] - s.pos[0], cam.eye[1] - s.pos[1], cam.eye[2] - s.pos[2]]), keyL = qRot(inv, KEY);
    const up = Math.abs(keyL[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const shadowM = mul(ortho(1.0, 0.5, 3.5), lookAt(keyL.map((v) => v * 2), [0, 0, 0], up));
    const toLocal = qMat(inv), day = world.info.mood === 'morning' ? 1 : world.info.mood === 'dawn' ? 0.4 : 0;
    const U = {
      uVP: cam.vp, uModel: model, uPose: ident(), uTime: s.time, uDensity: snow.density, uEye: cam.eye, uEyeL: eyeL, uKeyL: keyL, uKeyDir: KEY, uShadowM: shadowM,
      uKey: mood.key, uAmb0: mood.amb[0], uAmb1: mood.amb[1], uSky0: mood.sky[0], uSky1: mood.sky[1], uWin: mood.windows, uLit: s.lit, uDay: day, uStars: mood.stars, uAurora: mood.aurora,
      uRoom0: mood.room[0], uRoom1: mood.room[1], uBokeh0: mood.bokeh[0], uBokeh1: mood.bokeh[1], uBokeh2: mood.bokeh[2], uTable: mood.table, uObj: [...s.pos, s.pos[1]],
      uInvVP: inverse(cam.vp), uToLocal: new Float32Array([toLocal[0], toLocal[1], toLocal[2], toLocal[4], toLocal[5], toLocal[6], toLocal[8], toLocal[9], toLocal[10]]),
      uWhale: world.info.guest === 'whale' ? 1 : 0, uCover: 0, uSite: 1, uGlow: 2, uShadow: 3, uInside: 4, uPlate: 5, uT: 6, uB: 7,
      uPx: h * cam.proj[5] * 0.5, uWriting: s.writing, uVeil: s.veil, uFrost: 1, uRes: [w, h], uFade: s.fade ?? 1, uAspect: w / h, uVig: day ? [0.86, 0.88, 0.92] : [0.5, 0.48, 0.58],
    };
    this.bind(0, this.cover); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, COVER, COVER, 0, gl.RED, gl.FLOAT, snow.smooth());
    this.bind(1, this.site); this.bind(2, this.glow); this.bind(3, null); this.bind(4, null); this.bind(5, this.plate); this.bind(6, null); this.bind(7, null);
    // the water magnifies: the inside is drawn a little larger, about the globe's centre on screen
    const v = cam.vp, at = (r) => v[r] * s.pos[0] + v[4 + r] * s.pos[1] + v[8 + r] * s.pos[2] + v[12 + r];
    const cx = at(0) / at(3), cy = at(1) / at(3), K = 1 / LENS;
    const vpIn = Float32Array.from(v); for (let c = 0; c < 4; c++) { vpIn[c * 4] = v[c * 4] * K + v[c * 4 + 3] * cx * (1 - K); vpIn[c * 4 + 1] = v[c * 4 + 1] * K + v[c * 4 + 3] * cy * (1 - K); }
    const IN = { uVP: vpIn, uInvVP: inverse(vpIn), uPx: h * cam.proj[5] * 0.5 * K };
    const poses = world.dyn.map((d) => d.pose(s.time, s.now));
    const drawLand = () => { this.set({ uPose: ident() }); this.draw(this.land); this.models.forEach((m, i) => { this.set({ uPose: poses[i] }); this.draw(m); }); };

    // 1. shadows
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    this.use(P.depth, U, { uVP: shadowM, uModel: ident() }); drawLand();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    this.bind(3, this.shadowTex);

    // 2. the inside of the globe
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fb); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); this.use(P.sky, U, IN, { uEye: [cam.eye[0] - s.pos[0], cam.eye[1] - s.pos[1], cam.eye[2] - s.pos[2]] }); this.blit();
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); this.use(P.scene, U, IN); drawLand();
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.use(P.flake, U, IN);
    if (world.smoke.length) {
      const pts = [];
      for (const [i, p] of world.smoke.entries()) for (let k = 0; k < 9; k++) {
        const t = (s.time * 0.09 + k / 9 + i * 0.37) % 1;
        pts.push(p[0] + 0.03 * t * Math.sin(s.time * 0.4 + i * 2 + t * 5), p[1] + t * 0.15, p[2] + 0.03 * t * Math.cos(s.time * 0.33 + i + t * 4), 0.12 + 1.15 * t);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.smokeBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
      this.set({ uKind: 1 }); gl.bindVertexArray(this.smokeVao); gl.drawArrays(gl.POINTS, 0, pts.length / 4);
    }
    if (snow.drawn) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.flakeBuf); gl.bufferData(gl.ARRAY_BUFFER, snow.points.subarray(0, snow.drawn * 4), gl.DYNAMIC_DRAW);
      this.set({ uKind: 0 }); gl.bindVertexArray(this.flakeVao); gl.drawArrays(gl.POINTS, 0, snow.drawn);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); this.resolve(this.ms, this.inside);

    // 3. room, pedestal, glass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fb); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST); this.use(P.room, U); this.blit();
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); this.use(P.base, U); this.draw(this.base);
    this.set({ uPose: chain(translate(1.0, -0.8, 0), rotX(s.wind)) }); this.draw(this.key);
    this.bind(4, this.inside.tex);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); this.use(P.glass, U, { uCentre: [cx / 2 + 0.5, cy / 2 + 0.5] }); this.draw(this.ball); gl.disable(gl.CULL_FACE);
    this.resolve(this.ms, this.main);

    // 4. bloom and film
    gl.disable(gl.DEPTH_TEST);
    let src = this.main;
    this.use(P.down, U);
    this.mips.forEach((m, i) => { this.bind(6, src.tex); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h); this.set({ uPxl: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); this.blit(); src = m; });
    this.use(P.up, U); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.mips.length - 1; i > 0; i--) { const a = this.mips[i], b = this.mips[i - 1]; this.bind(6, a.tex); gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb); gl.viewport(0, 0, b.w, b.h); this.set({ uPxl: [1 / a.w, 1 / a.h] }); this.blit(); }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, outW, outH);
    this.bind(6, this.main.tex); this.bind(7, this.mips[0].tex); this.use(P.final, U); this.blit();
  }
}

function pedestal(lacquer) {
  const b = new Mesh(), brass = '#d9a24a', M = MAT.METAL;
  b.lathe([[0.9, -0.485], [0.915, -0.475], [0.93, -0.485], [0.932, -0.51], [0.92, -0.522]], 96, brass, M);
  b.lathe([[0, -1.05], [0.5, -1.05], [1.06, -1.05], [1.075, -1.055]], 96, '#1d3b2c'); // felt underneath
  b.lathe([[1.075, -1.055], [1.08, -1.03], [1.06, -1.005], [1.035, -0.995]], 96, lacquer);
  b.lathe([[1.035, -0.995], [1.04, -0.985], [1.03, -0.975]], 96, brass, M);
  b.lathe([[1.03, -0.975], [0.985, -0.94], [0.955, -0.88], [0.945, -0.8], [0.945, -0.7], [0.955, -0.62], [0.965, -0.58], [0.96, -0.55], [0.92, -0.522]], 96, lacquer);
  // name plate, bent around the front; colour carries its texture coordinates
  const n = 24, half = 0.47, y0 = -0.885, y1 = -0.665, R = 0.962;
  for (let i = 0; i < n; i++) {
    const a = ((i / n) * 2 - 1) * half, c = (((i + 1) / n) * 2 - 1) * half, p = (t, y, u, v) => [[Math.sin(t) * R, y, Math.cos(t) * R], [Math.sin(t), 0, Math.cos(t)], [u, v, 0]];
    const q = [p(a, y0, i / n, 0), p(c, y0, (i + 1) / n, 0), p(c, y1, (i + 1) / n, 1), p(a, y1, i / n, 1)];
    for (const k of [0, 1, 2, 0, 2, 3]) b.vert(...q[k], 9);
  }
  for (const s of [-1, 1]) b.in(Math.sin(s * half * 0.955) * (R + 0.002), (y0 + y1) / 2, Math.cos(half * 0.955) * (R + 0.002), () => b.ball(0.011, 0.011, 0.011, brass, M, 8));
  const k = new Mesh(); // winding key, pointing along +x
  k.push().at(-0.08, 0, 0).rz(-Math.PI / 2).cone(0.03, 0.03, 0.05, 16, brass, M).cone(0.014, 0.014, 0.19, 10, brass, M).pop();
  for (const s of [-1, 1]) {
    const N = 22, r = 0.045, t = 0.013;
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU, c = ((i + 1) / N) * TAU; k.rod([0.145 + Math.cos(a) * r * 0.8, s * 0.052 + Math.sin(a) * r, 0], [0.145 + Math.cos(c) * r * 0.8, s * 0.052 + Math.sin(c) * r, 0], t, t, brass, M, 7); }
  }
  return { base: b.build(), key: k.build() };
}

function inverse(m) {
  const a = Array.from(m), n = 4, r = Array.from(ident());
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c; i < n; i++) if (Math.abs(a[c * 4 + i]) > Math.abs(a[c * 4 + p])) p = i;
    for (let k = 0; k < n; k++) { [a[k * 4 + c], a[k * 4 + p]] = [a[k * 4 + p], a[k * 4 + c]]; [r[k * 4 + c], r[k * 4 + p]] = [r[k * 4 + p], r[k * 4 + c]]; }
    const d = a[c * 4 + c]; for (let k = 0; k < n; k++) { a[k * 4 + c] /= d; r[k * 4 + c] /= d; }
    for (let i = 0; i < n; i++) if (i !== c) { const f = a[c * 4 + i]; for (let k = 0; k < n; k++) { a[k * 4 + i] -= f * a[k * 4 + c]; r[k * 4 + i] -= f * r[k * 4 + c]; } }
  }
  return new Float32Array(r);
}
