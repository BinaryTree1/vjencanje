/* WeddingPaint: shows a three.js scene as a living painting.
   The scene is drawn to an off-screen image; the screen is then covered with thousands of brush strokes that take
   their colour from that image and turn to follow its edges, so the picture is repainted every frame.
     WeddingPaint.create(T, canvas, opts)  -> { renderer, scene, camera, U, resize(w, h), render(t), dispose() }
        U.uReveal 0..1 paints the picture in (large strokes first), U.uFade 0..1 takes the strokes off again
        (except inside the optional `keep` band).
     WeddingPaint.captions(root)           -> { update(cs, endAt, show) } bottom captions that switch with the scroll chapter
   Colours handed to custom shaders are plain screen (sRGB) values. */
(function () {
  const sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const c01 = (x) => Math.max(0, Math.min(1, x));
  const rng = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

  // Four stroke shapes stacked in one texture. Per pixel: slope across x, slope across y, paint height, coverage.
  function brushAtlas(T, kind) {
    const W = 128, H = 32, N = 4, out = new Uint8Array(W * H * N * 4), R = rng(kind === 'tile' ? 71 : kind === 'dab' ? 113 : 37);
    const table = new Float32Array(512); for (let i = 0; i < 512; i++) table[i] = R();
    const n1 = (x) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return table[i & 511] * (1 - k) + table[(i + 1) & 511] * k; };
    for (let v = 0; v < N; v++) {
      let a = new Float32Array(W * H), h = new Float32Array(W * H);
      if (kind === 'tile') {
        const wob = [R() * 0.1, R() * 0.1, R() * 0.1, R() * 0.1];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const u = (x / (W - 1)) * 2 - 1, w = (y / (H - 1)) * 2 - 1;
          const d = Math.min(1 - Math.abs(u) - (u > 0 ? wob[0] : wob[1]) * (0.5 + 0.5 * w), 1 - Math.abs(w) - (w > 0 ? wob[2] : wob[3]) * (0.5 + 0.5 * u)) - 0.1;
          a[y * W + x] = c01(d / 0.1);
          h[y * W + x] = c01(d / 0.3) * (0.82 + 0.18 * n1(x * 0.21 + y * 0.37 + v * 31));
        }
      } else {
        const rows = kind === 'dab' ? 6 : 13, cap = kind === 'dab' ? 0.32 : 0.15, dryFrom = kind === 'dab' ? 0.75 : 0.45;
        const st = [], en = [], hg = [], ph = [];
        for (let b = 0; b < rows; b++) { st.push(R() * 0.07); en.push(1 - R() * (kind === 'dab' ? 0.08 : 0.22)); hg.push(0.35 + 0.65 * R()); ph.push(R() * 400); }
        for (let y = 0; y < H; y++) {
          const fy = (y / H) * rows, b = Math.min(rows - 1, Math.floor(fy)), prof = Math.pow(Math.sin(Math.PI * (fy - b)), 0.5), w = (y / (H - 1)) * 2 - 1;
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1), cp = c01(Math.min(u, 1 - u) / cap), hw = Math.sqrt(cp * (2 - cp));
            const env = 1 - sm(hw - 0.3, hw, Math.abs(w));
            const dry = sm(dryFrom, 1, u), streak = sm(dry * 1.15 - 0.4, dry * 1.15 - 0.15, n1(x * 0.06 + ph[b]));
            const ends = sm(st[b], st[b] + 0.05, u) * (1 - sm(en[b] - 0.1, en[b], u));
            const cov = env * streak * ends;
            a[y * W + x] = cov;
            h[y * W + x] = cov * (0.3 + 0.7 * hg[b] * prof) * (0.85 + 0.15 * n1(x * 0.33 + ph[b] * 3));
          }
        }
      }
      const blur = (src) => { const d = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) { c++; continue; } s += src[yy * W + xx]; c++; } d[y * W + x] = s / c; } return d; };
      a = blur(a); h = blur(h);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, o = ((v * H + y) * W + x) * 4;
        const gx = h[y * W + Math.min(W - 1, x + 1)] - h[y * W + Math.max(0, x - 1)], gy = h[Math.min(H - 1, y + 1) * W + x] - h[Math.max(0, y - 1) * W + x];
        out[o] = Math.round(c01(0.5 + gx * 2.2) * 255); out[o + 1] = Math.round(c01(0.5 + gy * 2.2) * 255); out[o + 2] = Math.round(c01(h[i]) * 255); out[o + 3] = Math.round(c01(a[i]) * 255);
      }
    }
    const tex = new T.DataTexture(out, W, H * N, T.RGBAFormat);
    tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    return tex;
  }

  const COMMON = [
    'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
    'uniform float uSat; uniform float uContrast;',
    'vec3 grade(vec3 c) { c = mix(vec3(lum(c)), c, uSat); c = (c - 0.5) * uContrast + 0.5; return clamp(c, 0.0, 1.0); }',
  ].join('\n');

  const STROKE_VERT = [
    'attribute vec2 aPos; attribute vec4 aSeed;',
    'uniform sampler2D tScene; uniform vec2 uRes; uniform float uPx; uniform float uTime;',
    'uniform float uLen; uniform float uWid; uniform float uAlpha; uniform float uNeed; uniform float uDetail; uniform float uGrad; uniform float uOrder;',
    'uniform float uEdge; uniform float uAngJit; uniform float uFlowScale; uniform float uFlowAmp; uniform float uFlowBase; uniform float uFlowSpeed;',
    'uniform float uHue; uniform float uVal; uniform float uBoil; uniform float uReveal; uniform float uFade; uniform vec4 uKeep;',
    'varying vec2 vUv; varying vec3 vCol; varying float vA; varying vec2 vRot; varying float vSeed;',
    COMMON,
    'vec3 hueShift(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a), sa = sin(a); return c * ca + cross(k, c) * sa + k * dot(k, c) * (1.0 - ca); }',
    'void main() {',
    '  float bt = floor(uTime * 2.5 + aSeed.x * 9.0);',
    '  vec2 p = aPos + (vec2(hash(aSeed.xy + bt), hash(aSeed.yx + bt * 1.7)) - 0.5) * uBoil * uPx / uRes;',
    '  vec2 e = uGrad * uPx / uRes;',
    '  vec3 c0 = texture2D(tScene, p).rgb;',
    '  float lx = lum(texture2D(tScene, p + vec2(e.x, 0.0)).rgb) - lum(texture2D(tScene, p - vec2(e.x, 0.0)).rgb);',
    '  float ly = lum(texture2D(tScene, p + vec2(0.0, e.y)).rgb) - lum(texture2D(tScene, p - vec2(0.0, e.y)).rgb);',
    '  float gm = length(vec2(lx, ly));',
    '  float we = clamp(gm * uEdge, 0.0, 1.0);',
    '  float aE = atan(ly, lx) + 1.5708;',
    '  vec2 fp = p * vec2(uRes.x / uRes.y, 1.0) * uFlowScale;',
    '  float aF = uFlowBase + (vnoise(fp + uTime * uFlowSpeed) - 0.5) * 2.0 * uFlowAmp;',
    '  vec2 dd = mix(vec2(cos(2.0 * aF), sin(2.0 * aF)), vec2(cos(2.0 * aE), sin(2.0 * aE)), we);',
    '  float ang = 0.5 * atan(dd.y, dd.x) + (aSeed.z - 0.5) * uAngJit;',
    '  float need = uNeed > 0.0 ? smoothstep(uNeed * 0.5, uNeed * 1.5, gm) : 1.0;',
    '  float th = uOrder * 0.55 + aSeed.y * 0.35;',
    '  float rv = smoothstep(th, th + 0.1, uReveal);',
    '  float keep = uKeep.w * smoothstep(uKeep.x - uKeep.z, uKeep.x + uKeep.z, p.y) * (1.0 - smoothstep(uKeep.y - uKeep.z, uKeep.y + uKeep.z, p.y));',
    '  float fd = 1.0 - smoothstep(aSeed.z * 0.8, aSeed.z * 0.8 + 0.2, uFade * (1.0 - keep));',
    '  float sz = (0.75 + 0.5 * aSeed.w) * mix(1.0, uDetail, we) * need * uPx * step(0.004, rv * fd);',
    '  vec2 q = position.xy * vec2(uLen, uWid) * sz;',
    '  float ca = cos(ang), sa = sin(ang);',
    '  q = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca);',
    '  gl_Position = vec4((p * uRes + q) / uRes * 2.0 - 1.0, 0.0, 1.0);',
    '  vec3 col = hueShift(grade(c0), (aSeed.y - 0.5) * uHue) * (1.0 + (aSeed.x - 0.5) * uVal);',
    '  vUv = vec2(position.x + 0.5, (position.y + 0.5 + floor(aSeed.w * 3.999)) / 4.0);',
    '  vA = uAlpha * rv * fd; vRot = vec2(ca, sa); vCol = col; vSeed = aSeed.x;',
    '}',
  ].join('\n');

  const STROKE_FRAG = [
    'uniform sampler2D tBrush; uniform float uImpasto; uniform float uSpark; uniform float uTime;',
    'varying vec2 vUv; varying vec3 vCol; varying float vA; varying vec2 vRot; varying float vSeed;',
    'void main() {',
    '  vec4 b = texture2D(tBrush, vUv);',
    '  float a = b.a * vA; if (a < 0.012) discard;',
    '  vec2 n = (b.xy - 0.5) * 2.0;',
    '  vec2 ns = vec2(n.x * vRot.x - n.y * vRot.y, n.x * vRot.y + n.y * vRot.x);',
    '  float lit = dot(ns, vec2(0.55, -0.83)) * uImpasto;',
    '  vec3 c = vCol * (0.9 + 0.2 * b.b) * (1.0 + lit) + max(lit, 0.0) * 0.1;',
    '  float gold = clamp((vCol.r - vCol.b) * 2.2, 0.0, 1.0) * step(0.35, vCol.r);',
    '  c += uSpark * gold * pow(max(0.0, sin(uTime * 1.7 + vSeed * 251.0)), 14.0) * vec3(1.0, 0.92, 0.6);',
    '  gl_FragColor = vec4(c, a);',
    '}',
  ].join('\n');

  const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const UNDER_FRAG = [
    'uniform sampler2D tScene; uniform vec2 uRes; uniform vec3 uGround; uniform float uReveal; uniform float uFade; uniform float uUnder; uniform float uUnderMul; uniform vec4 uKeep; varying vec2 vUv;',
    COMMON,
    'void main() {',
    '  vec2 e = 3.5 / uRes;',
    '  vec3 c = (texture2D(tScene, vUv).rgb * 2.0 + texture2D(tScene, vUv + vec2(e.x, e.y)).rgb + texture2D(tScene, vUv + vec2(-e.x, e.y)).rgb + texture2D(tScene, vUv + vec2(e.x, -e.y)).rgb + texture2D(tScene, vUv - vec2(e.x, e.y)).rgb) / 6.0;',
    '  float keep = uKeep.w * smoothstep(uKeep.x - uKeep.z, uKeep.x + uKeep.z, vUv.y) * (1.0 - smoothstep(uKeep.y - uKeep.z, uKeep.y + uKeep.z, vUv.y));',
    '  float k = uUnder * smoothstep(0.0, 0.35, uReveal) * (1.0 - smoothstep(0.3, 0.95, uFade * (1.0 - keep)));',
    '  gl_FragColor = vec4(mix(uGround, grade(c) * uUnderMul, k), 1.0);',
    '}',
  ].join('\n');
  const WEAVE_FRAG = [
    'uniform float uWeave; uniform float uFreq; varying vec2 vUv;',
    'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'void main() {',
    '  vec2 f = gl_FragCoord.xy * uFreq;',
    '  float w = sin(f.x) * sin(f.y) * 0.5 + 0.5;',
    '  float g = hash(floor(gl_FragCoord.xy * 0.5));',
    '  gl_FragColor = vec4(vec3(1.0 - uWeave * (0.6 * w + 0.4 * g)), 1.0);',
    '}',
  ].join('\n');

  function create(T, canvas, opts) {
    const o = Object.assign({
      ground: 0xEDE3CC, maxPR: 1.5, fov: 42, near: 0.1, far: 400, brush: 'bristle',
      sat: 1.15, contrast: 1.06, impasto: 0.55, weave: 0.07, under: 0.9, underMul: 1, spark: 0,
      // gridW x gridH: the picture size the strokes are laid out for (stroke sizes below are in these units). A phone
      // screen by default; a wide screen passes its own shape so the strokes stay evenly spread.
      gridW: 390, gridH: 844,
      // keep: [from, to, softness] in screen height (0 bottom, 1 top): a band of the picture that stays when uFade takes the rest away
      keep: null,
      edge: 9, angJit: 0.3, flowScale: 2.4, flowAmp: 2.6, flowBase: 0.2, flowSpeed: 0.02, hue: 0.07, val: 0.2, boil: 0.8,
      // step: grid spacing, len/wid: stroke size, all in px of a 390 px wide phone. need: only paint where there is detail.
      layers: [
        { step: 22, len: 66, wid: 21, alpha: 0.96, need: 0, detail: 0.8, grad: 9 },
        { step: 11, len: 36, wid: 10, alpha: 0.92, need: 0, detail: 0.7, grad: 5 },
        { step: 6, len: 19, wid: 5.5, alpha: 0.92, need: 0.035, detail: 0.8, grad: 3 },
        { step: 3.5, len: 10, wid: 3.2, alpha: 0.95, need: 0.06, detail: 0.9, grad: 1.6 },
      ],
    }, opts || {});
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const PR = Math.min(window.devicePixelRatio || 1, o.maxPR);
    renderer.setPixelRatio(PR);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(o.fov, 390 / 844, o.near, o.far);
    const rt = new T.WebGLRenderTarget(390, 844, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true });
    rt.texture.encoding = T.sRGBEncoding;
    const brush = brushAtlas(T, o.brush);
    const U = {
      tScene: { value: rt.texture }, tBrush: { value: brush }, uRes: { value: new T.Vector2(390, 844) }, uPx: { value: 1 }, uTime: { value: 0 },
      uReveal: { value: 0 }, uFade: { value: 0 }, uGround: { value: new T.Color(o.ground) }, uSat: { value: o.sat }, uContrast: { value: o.contrast },
      uImpasto: { value: o.impasto }, uSpark: { value: o.spark }, uUnder: { value: o.under }, uUnderMul: { value: o.underMul }, uKeep: { value: new T.Vector4(o.keep ? o.keep[0] : 0, o.keep ? o.keep[1] : 0, o.keep ? o.keep[2] : 0.01, o.keep ? 1 : 0) },
      uEdge: { value: o.edge }, uAngJit: { value: o.angJit }, uFlowScale: { value: o.flowScale }, uFlowAmp: { value: o.flowAmp }, uFlowBase: { value: o.flowBase }, uFlowSpeed: { value: o.flowSpeed },
      uHue: { value: o.hue }, uVal: { value: o.val }, uBoil: { value: o.boil },
    };
    const post = new T.Scene(), ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new T.PlaneGeometry(2, 2);
    const flat = { depthTest: false, depthWrite: false };
    const under = new T.Mesh(quad, new T.ShaderMaterial(Object.assign({ uniforms: U, vertexShader: QUAD_VERT, fragmentShader: UNDER_FRAG }, flat)));
    under.frustumCulled = false; under.renderOrder = 0; post.add(under);
    const R = rng(20270424), disposables = [quad, brush, rt, under.material];
    o.layers.forEach((L, li) => {
      const nx = Math.ceil(o.gridW / L.step), ny = Math.ceil(o.gridH / L.step), n = nx * ny;
      const pos = new Float32Array(n * 2), seed = new Float32Array(n * 4), idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), s = idx[i]; idx[i] = idx[j]; idx[j] = s; }
      for (let k = 0; k < n; k++) {
        const i = idx[k], cx = i % nx, cy = Math.floor(i / nx);
        pos[k * 2] = (cx + R()) / nx; pos[k * 2 + 1] = (cy + R()) / ny;
        seed[k * 4] = R(); seed[k * 4 + 1] = R(); seed[k * 4 + 2] = R(); seed[k * 4 + 3] = R();
      }
      const base = new T.PlaneGeometry(1, 1), geo = new T.InstancedBufferGeometry();
      geo.index = base.index; geo.setAttribute('position', base.attributes.position);
      geo.setAttribute('aPos', new T.InstancedBufferAttribute(pos, 2)); geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seed, 4));
      geo.instanceCount = n;
      const mat = new T.ShaderMaterial(Object.assign({
        uniforms: Object.assign({}, U, { uLen: { value: L.len }, uWid: { value: L.wid }, uAlpha: { value: L.alpha }, uNeed: { value: L.need || 0 }, uDetail: { value: L.detail == null ? 1 : L.detail }, uGrad: { value: L.grad || L.wid }, uOrder: { value: o.layers.length > 1 ? li / (o.layers.length - 1) : 0 } }),
        vertexShader: STROKE_VERT, fragmentShader: STROKE_FRAG, transparent: true,
      }, flat));
      const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 1 + li; post.add(mesh);
      disposables.push(geo, mat);
    });
    const weave = new T.Mesh(quad, new T.ShaderMaterial(Object.assign({ uniforms: { uWeave: { value: o.weave }, uFreq: { value: 2.4 / PR } }, vertexShader: QUAD_VERT, fragmentShader: WEAVE_FRAG, transparent: true, blending: T.MultiplyBlending }, flat)));
    weave.frustumCulled = false; weave.renderOrder = 50; post.add(weave); disposables.push(weave.material);

    return {
      renderer, scene, camera, U, PR,
      resize(w, h) { renderer.setSize(w, h, false); rt.setSize(Math.round(w), Math.round(h)); U.uRes.value.set(w, h); U.uPx.value = w / o.gridW; camera.aspect = w / h; camera.updateProjectionMatrix(); },
      render(t) { U.uTime.value = t; weave.material.uniforms.uWeave.value = o.weave * (1 - U.uFade.value); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(post, ortho); },
      dispose() { disposables.forEach((d) => d.dispose()); renderer.dispose(); },
    };
  }

  // Captions at the bottom of the screen: one per chapter, cross-fading as the reader scrolls. At endAt the caption
  // bar leaves and the final card ([data-final]) comes in.
  function captions(root) {
    const caps = Array.prototype.map.call(root.querySelectorAll('[data-cap]'), (el) => ({ el, i: Number(el.getAttribute('data-cap')), op: -1 }));
    const dots = Array.prototype.slice.call(root.querySelectorAll('[data-dot]'));
    const bars = Array.prototype.slice.call(root.querySelectorAll('[data-capbar]')), fins = Array.prototype.slice.call(root.querySelectorAll('[data-final]'));
    let lastDot = -1, lastBar = -1, lastFin = -1;
    return {
      update(cs, endAt, show) {
        caps.forEach((c) => {
          const d = cs - c.i, op = c.i === 0 && d < 0 ? 1 : 1 - sm(0.26, 0.5, Math.abs(d));
          const r = Math.round(op * 100) / 100;
          if (r !== c.op) { c.op = r; c.el.style.opacity = String(r); c.el.style.visibility = r <= 0 ? 'hidden' : 'visible'; }
          if (r > 0) c.el.style.transform = 'translateY(' + (-d * 30).toFixed(1) + 'px)';
        });
        const active = Math.max(0, Math.min(dots.length - 1, Math.round(cs)));
        if (active !== lastDot) { lastDot = active; dots.forEach((el, i) => { el.style.opacity = i === active ? '1' : '0.38'; el.style.transform = i === active ? 'scale(1.5)' : 'scale(1)'; }); }
        const bar = Math.round((1 - sm(endAt - 0.05, endAt + 0.25, cs)) * (show == null ? 1 : show) * 100) / 100;
        if (bar !== lastBar) { lastBar = bar; bars.forEach((el) => { el.style.opacity = String(bar); }); }
        const f = Math.round(sm(endAt + 0.2, endAt + 0.55, cs) * 100) / 100;
        if (f !== lastFin) { lastFin = f; fins.forEach((fin) => { fin.style.opacity = String(f); fin.style.visibility = f <= 0 ? 'hidden' : 'visible'; fin.style.transform = 'translateY(' + ((1 - f) * 18).toFixed(1) + 'px)'; }); }
      },
    };
  }

  window.WeddingPaint = { create, captions, sm };
})();
