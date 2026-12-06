/* The scroll story at the top of the page: Maja and Filip dance in a water garden that is repainted every frame in
   dabs of colour. Scrolling winds the dance like a music box and moves the day from morning to lantern dusk and
   back to dawn; at the end the painting lifts off and leaves the invitation on plain paper.
   Needs three.js (THREE), paint.js (WeddingPaint), figures.js (WeddingFigures), models.js and motion.js.
     WeddingStory.start(root)  root: the [data-story] section; returns false if the story cannot run here. */
(function () {
  class Story {
    // Runs the story. root is the tall scroll section, stage the screen-high sticky box inside it, canvas the painting.
    _build(canvas, root, stage, T, P) {
      const sm = P.sm, lerp = (a, b, k) => a + (b - a) * k;
      const END = 4.45, MAXC = 5.4;
      // how far the picture is lifted so the captions never cover the couple; wide screens have taller captions
      const SHIFT = canvas.clientWidth > canvas.clientHeight ? 84 : 64;
      // Music box: scrolling winds the dance, which then plays out at a slow, even pace (PACE of the recorded speed).
      // STOPS is the moment of the recording reached at each chapter; RESTS are the moments with a graceful pose:
      // when the reader stops scrolling, the dance carries on to the nearest one and holds it.
      const PACE = 0.42, STOPS = [0.4, 2.1, 5.1, 6.9, 9.9, 12.9, 14.1];
      const RESTS = [0.4, 1.0, 2.1, 3.3, 5.1, 5.7, 6.9, 9.3, 9.9, 11.7, 12.9, 13.5, 14.1];
      const danceAt = (c) => { const i = Math.max(0, Math.min(STOPS.length - 2, Math.floor(c))); return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * Math.max(0, Math.min(1, c - i)); };
      // The strokes are laid out for the shape of this screen. Large screens get more strokes, up to a limit; past it
      // the strokes simply grow, which is the chunky look of the painting on a desktop.
      const cw = canvas.clientWidth || 390, ch = canvas.clientHeight || 844, grow = Math.sqrt(Math.max(1, (cw * ch) / (2.6 * 390 * 844)));
      const painter = P.create(T, canvas, Object.assign(this._style(), { gridW: cw / grow, gridH: ch / grow }));
      const { camera, U } = painter;
      const world = this._world(T, P, painter);
      const postcards = this._postcards(painter, world, grow);
      const fig = world.fig, KEYS = world.keys, O = world.orbit;
      let revealAt = -1, loaded = false;
      fig.ready.then(() => { loaded = true; });
      const failSafe = setTimeout(() => { loaded = true; }, 6000);
      // A reader who has not moved gets one wordless demonstration: a little after the painting
      // has revealed, the page dips and settles back by itself, winding the dance a few steps.
      // The reader's first wheel, touch or key cancels it for good; reduced motion skips it.
      let touched = false;
      const firstTouch = () => { touched = true; ['wheel', 'touchstart', 'keydown'].forEach((e) => window.removeEventListener(e, firstTouch)); };
      ['wheel', 'touchstart', 'keydown'].forEach((e) => window.addEventListener(e, firstTouch, { passive: true }));
      const nudge = () => {
        if (touched || window.scrollY > 4 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const A = 170, D = 1800;
        let t0 = 0;
        const step = (t) => {
          if (touched) return;
          if (!t0) t0 = t;
          const k = Math.min(1, (t - t0) / D);
          window.scrollTo(0, Math.round(Math.sin(Math.PI * k) * A));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      };
      const nudgeTimer = setTimeout(nudge, 5200);
      // The cue is a button too: a tap carries the story one chapter on. The skip jumps to the
      // invitation. Both count as the reader's first touch, so the nudge never fights them.
      const rootTop = () => root.getBoundingClientRect().top + window.scrollY;
      const cueEl = root.querySelector('[data-cue]'), skipEl = root.querySelector('[data-skip]');
      const progressEl = root.querySelector('[data-progress]');
      let lastProg = -1;
      const glide = (c) => { firstTouch(); window.scrollTo({ top: rootTop() + c * chapter(), behavior: 'smooth' }); };
      const onCue = () => glide(Math.min(MAXC, Math.floor(raw + 1.001)));
      const onSkip = () => glide(MAXC);
      if (cueEl) cueEl.addEventListener('click', onCue);
      if (skipEl) skipEl.addEventListener('click', onSkip);
      const caps = P.captions(root);
      const camPos = new T.Vector3(), look = new T.Vector3(), orb = new T.Vector3(), cenV = new T.Vector3();
      const clock = new T.Clock();
      let raf = 0, frame = 0, lastW = 0, lastH = 0, visible = true, raw = 0, cs = 0, danced = 0, rate = 0, mb = 0, idle = 0, lastRaw = -1, still = 0;
      // Chapters are one screen of scrolling each, but never less than 1100px: a mouse notch is a fixed ~120px, so on
      // a short laptop screen a screen-sized chapter made the story race. The section is sized here to match; the CSS
      // height (640svh) only holds its place until this runs.
      const screen = () => stage.clientHeight || window.innerHeight || 844;
      const chapter = () => Math.max(screen(), 1100);
      const layout = () => { root.style.height = Math.round(MAXC * chapter() + screen()) + 'px'; };
      const onScroll = () => { raw = (window.scrollY - (root.getBoundingClientRect().top + window.scrollY)) / chapter(); };
      const onResize = () => { layout(); onScroll(); };
      window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onResize); onResize(); cs = Math.max(0, Math.min(MAXC, raw));
      danced = Math.max(0, danceAt(cs) - 0.4); fig.seek(danced);
      const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; }) : null;
      if (io) io.observe(canvas);

      const tick = () => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
        if (dt <= 0) return;
        // the pictures on the page borrow the renderer: every frame while the story is out of sight, every third otherwise
        if ((!visible || ++frame % 3 === 0) && postcards.paintNext(t)) lastW = 0;
        if (!visible) return;
        const w = canvas.clientWidth || 390, h = canvas.clientHeight || 844;
        if (w !== lastW || h !== lastH) { lastW = w; lastH = h; painter.resize(w, h); }
        const goal = Math.max(0, Math.min(MAXC, raw));
        cs += (goal - cs) * (1 - Math.exp(-dt * 3.2));
        if (Math.abs(goal - cs) < 0.0004) cs = goal;
        // the picture paints itself in once the couple has loaded, and its strokes lift off again at the end
        if (loaded && revealAt < 0) revealAt = t;
        const reveal = revealAt < 0 ? 0 : Math.min(1, (t - revealAt) / 3.4);
        U.uReveal.value = reveal;
        U.uFade.value = sm(END, END + 0.5, cs);
        caps.update(cs, END, sm(0.25, 0.8, reveal));
        if (progressEl) { const w = Math.round(Math.max(0, Math.min(1, cs / END)) * 1000) / 10; if (w !== lastProg) { lastProg = w; progressEl.style.width = w + '%'; } }
        // the dance follows the scroll: forwards when scrolling down, backwards when scrolling up, still when the reader rests
        if (Math.abs(raw - lastRaw) > 0.0005) { idle = 0; lastRaw = raw; } else idle += dt;
        let want = danceAt(goal);
        if (idle > 0.35 || reveal < 1) want = RESTS.reduce((best, r) => (Math.abs(r - want) < Math.abs(best - want) ? r : best), RESTS[0]);
        const aim = reveal <= 0 ? 0 : Math.max(-PACE, Math.min(PACE, (want - danced) * 1.5));
        rate += (aim - rate) * (1 - Math.exp(-dt * 3.5));
        if (Math.abs(want - danced) < 0.003 && Math.abs(rate) < 0.004) rate = 0;
        danced += rate * dt; mb += Math.abs(rate / PACE) * dt;
        // once the dance has stopped, the gown gets a moment to settle and then everything holds still
        if (rate !== 0) still = 0; else still += dt;
        if (still < 1.5) fig.step(dt, rate);

        // camera: circles the couple for the first chapter, then moves through the key shots
        const cen = fig.centroid;
        cenV.set(cen.x, O.lookY, cen.z);
        const a = lerp(O.from, O.to, sm(0, 1, cs)) + Math.sin(mb * 0.13) * 0.05;
        orb.set(cenV.x + Math.sin(a) * O.dist, O.camY, cenV.z + Math.cos(a) * O.dist);
        let fov = O.fov;
        if (cs < KEYS[0].c) { const k = sm(1, KEYS[0].c, cs); camPos.lerpVectors(orb, KEYS[0].p, k); look.lerpVectors(cenV, KEYS[0].l, k); fov = lerp(O.fov, KEYS[0].f, k); }
        else { let A = KEYS[0], B = KEYS[1]; for (let i = 1; i < KEYS.length; i++) if (cs >= KEYS[i - 1].c) { A = KEYS[i - 1]; B = KEYS[i]; } const k = sm(A.c, B.c, cs); camPos.lerpVectors(A.p, B.p, k); look.lerpVectors(A.l, B.l, k); fov = lerp(A.f, B.f, k); }
        camPos.x += Math.sin(mb * 0.21) * 0.05; camPos.y += Math.sin(mb * 0.17) * 0.03;
        camera.position.copy(camPos); camera.lookAt(look);
        // the picture sits a little high so the captions at the bottom never cover the couple
        camera.fov = fov; camera.setViewOffset(w, h, 0, SHIFT * (h / 844), w, h);
        // the whole picture runs on music-box time, so it rests when the dance rests
        world.update(mb, cs, camPos, cenV);
        painter.render(mb);
      };
      tick();

      return () => { cancelAnimationFrame(raf); clearTimeout(failSafe); clearTimeout(nudgeTimer); firstTouch(); if (cueEl) cueEl.removeEventListener('click', onCue); if (skipEl) skipEl.removeEventListener('click', onSkip); if (io) io.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); world.dispose(); painter.dispose(); };
    }

    // How the picture is painted: short soft dabs of broken colour that shimmer a little.
    // The small pictures further down the page (<canvas data-paint="name">) are painted by the same engine: the garden
    // seen from another spot at another time of day. Each one paints itself in when it first comes into view and then
    // stays alive (strokes shimmer, water moves, lanterns flicker). They share the story's renderer, one picture per
    // frame, so they cost nothing while out of sight. Returns { paintNext(t) }: true when it used the renderer.
    _postcards(painter, world, strokeScale) {
      const { renderer, camera, U } = painter, sm = window.WeddingPaint.sm;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const cards = Array.prototype.map.call(document.querySelectorAll('canvas[data-paint]'), (cv) => ({ cv, shot: world.shots[cv.getAttribute('data-paint')], still: calm, seen: false, since: -1, done: false }))
        .filter((c) => c.shot);
      const io = new IntersectionObserver((es) => es.forEach((e) => { const c = cards.find((x) => x.cv === e.target); if (c) c.seen = e.isIntersecting; }), { rootMargin: '60px' });
      cards.forEach((c) => { io.observe(c.cv); const g = c.cv.getContext('2d'); g.clearRect(0, 0, c.cv.width, c.cv.height); });
      const paint = (c, t) => {
        const cv = c.cv, w = Math.round(cv.clientWidth), h = Math.round(cv.clientHeight);
        if (!w || !h) return false;
        if (c.since < 0) c.since = t;
        const keep = U.uKeep.value.w, shown = world.fig.group.visible;
        painter.resize(w, h);
        U.uPx.value = strokeScale; U.uFade.value = 0; U.uKeep.value.w = 0;
        U.uReveal.value = c.still ? 1 : sm(0, 1.8, t - c.since);
        camera.clearViewOffset(); camera.fov = c.shot.f; camera.position.copy(c.shot.p); camera.lookAt(c.shot.l); camera.updateProjectionMatrix();
        world.fig.group.visible = false; renderer.shadowMap.autoUpdate = false; // the couple is not in these views
        world.update(t, c.shot.c, c.shot.p, c.shot.l);
        painter.render(t);
        world.fig.group.visible = shown; renderer.shadowMap.autoUpdate = true; U.uKeep.value.w = keep;
        const src = renderer.domElement;
        if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; }
        const g = cv.getContext('2d'), W = cv.width, H = cv.height, edge = cv.getAttribute('data-fade') || 'top';
        g.globalCompositeOperation = 'copy'; g.drawImage(src, 0, 0);
        // edges melt into the page
        g.globalCompositeOperation = 'destination-in';
        if (edge === 'round') { g.save(); g.translate(W / 2, H / 2); g.scale(W / 2, H / 2); const gr = g.createRadialGradient(0, 0, 0.35, 0, 0, 1); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore(); }
        else if (edge !== 'none') { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, edge === 'bottom' ? '#000' : 'rgba(0,0,0,0)'); gr.addColorStop(0.4, '#000'); gr.addColorStop(0.65, '#000'); gr.addColorStop(1, edge === 'top' ? '#000' : 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
        g.globalCompositeOperation = 'source-over';
        if (c.still) c.done = true;
        return true;
      };
      let turn = 0;
      return {
        paintNext(t) {
          for (let k = 0; k < cards.length; k++) { const c = cards[(turn + k) % cards.length]; if (c.seen && !c.done && paint(c, t)) { turn = (turn + k + 1) % cards.length; return true; } }
          return false;
        },
      };
    }

    _style() {
      return {
        ground: 0xEEF0E6, brush: 'dab', sat: 1.14, contrast: 1.0, impasto: 0.35, weave: 0.06, under: 0.92, keep: [0.03, 0.25, 0.06],
        edge: 6, angJit: 0.6, flowScale: 2.0, flowAmp: 0.6, flowBase: 0, flowSpeed: 0.03, hue: 0.16, val: 0.18, boil: 1.4,
        layers: [
          { step: 17, len: 34, wid: 17, alpha: 0.95, need: 0, detail: 0.85, grad: 8 },
          { step: 8.5, len: 18, wid: 8.5, alpha: 0.9, need: 0, detail: 0.8, grad: 4.5 },
          { step: 5, len: 10.5, wid: 5.2, alpha: 0.9, need: 0.03, detail: 0.85, grad: 2.6 },
          { step: 3.2, len: 6.5, wid: 3.2, alpha: 0.95, need: 0.055, detail: 1, grad: 1.5 },
        ],
      };
    }
    // The world that gets painted: a water garden whose light moves from morning to dusk as the reader scrolls.
    _world(T, P, painter) {
      const sm = P.sm, lerp = (a, b, k) => a + (b - a) * k;
      const V = (x, y, z) => new T.Vector3(x, y, z);
      const C = (h) => new T.Color(h).convertSRGBToLinear();
      const R = (() => { let s = 1899; return (a, b) => { s = (s * 1664525 + 1013904223) >>> 0; return a + (s / 4294967296) * (b - a); }; })();
      const { scene, renderer } = painter;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      scene.fog = new T.FogExp2(0xffffff, 0.011);

      const NOISE = [
        'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
        'float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 7.3) + 0.2 * vnoise(p * 4.3 + 1.9); }',
      ].join('\n');
      const SKYFN = [
        'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uCloud; uniform float uT;',
        'vec3 skyCol(vec3 d) {',
        '  vec3 c = mix(uHor, uTop, pow(clamp(d.y, 0.0, 1.0), 0.55));',
        '  float cl = smoothstep(0.42, 0.72, fbm(vec2(atan(d.x, -d.z) * 3.0 + uT * 0.012, d.y * 9.0))) * smoothstep(0.02, 0.2, d.y);',
        '  return mix(c, uCloud, cl * 0.8); }',
      ].join('\n');
      const dm = new T.Object3D(), col = new T.Color();
      const lam = (hex, extra) => new T.MeshLambertMaterial(Object.assign({ color: C(hex) }, extra || {}));

      // ---- light of the day: 0 morning, 1 midday, 2 golden hour, 3 dusk ----
      const rgb = (r, g, b) => new T.Color(r, g, b);
      const PAL = [
        { top: rgb(0.60, 0.72, 0.92), hor: rgb(0.99, 0.84, 0.80), cloud: rgb(1.0, 0.93, 0.90), deep: rgb(0.30, 0.50, 0.52), fog: rgb(0.88, 0.86, 0.90), glow: rgb(0.5, 0.35, 0.25), sun: new T.Color(0xffe0c0), sunI: 1.5, hs: new T.Color(0xd4deff), hg: new T.Color(0x86a070), hI: 0.9, dir: V(0.5, 0.3, -0.8) },
        { top: rgb(0.32, 0.56, 0.92), hor: rgb(0.78, 0.89, 0.97), cloud: rgb(1.0, 1.0, 1.0), deep: rgb(0.16, 0.42, 0.44), fog: rgb(0.80, 0.88, 0.95), glow: rgb(0.2, 0.2, 0.18), sun: new T.Color(0xfff6e0), sunI: 1.9, hs: new T.Color(0xc0d8ff), hg: new T.Color(0x8aac62), hI: 0.95, dir: V(0.25, 0.9, 0.2) },
        { top: rgb(0.40, 0.48, 0.80), hor: rgb(1.0, 0.70, 0.40), cloud: rgb(1.0, 0.80, 0.60), deep: rgb(0.28, 0.36, 0.34), fog: rgb(0.96, 0.76, 0.58), glow: rgb(0.7, 0.4, 0.12), sun: new T.Color(0xffa850), sunI: 2.0, hs: new T.Color(0xcab8e4), hg: new T.Color(0x8c7c52), hI: 0.7, dir: V(-0.55, 0.2, -0.8) },
        { top: rgb(0.09, 0.12, 0.36), hor: rgb(0.56, 0.36, 0.58), cloud: rgb(0.52, 0.42, 0.66), deep: rgb(0.06, 0.12, 0.24), fog: rgb(0.22, 0.2, 0.42), glow: rgb(0.16, 0.14, 0.3), sun: new T.Color(0x8fa8ff), sunI: 0.55, hs: new T.Color(0x5560b0), hg: new T.Color(0x1c2a3a), hI: 0.6, dir: V(0.3, 0.55, -0.75) },
      ];
      const pick = (tod) => { const i = Math.min(2, Math.floor(tod)); return [PAL[i], PAL[i + 1], tod - i]; };
      const skyU = { uTop: { value: rgb(0, 0, 0) }, uHor: { value: rgb(0, 0, 0) }, uCloud: { value: rgb(1, 1, 1) }, uT: { value: 0 }, uSun: { value: V(0, 1, 0) }, uGlow: { value: rgb(0, 0, 0) }, uDeep: { value: rgb(0, 0, 0) }, uFog: { value: rgb(1, 1, 1) } };

      const sky = new T.Mesh(new T.SphereGeometry(260, 36, 20), new T.ShaderMaterial({
        uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: ['uniform vec3 uSun; uniform vec3 uGlow; varying vec3 vDir;', NOISE, SKYFN, 'void main() { vec3 d = normalize(vDir); gl_FragColor = vec4(skyCol(d) + uGlow * pow(max(dot(d, uSun), 0.0), 18.0), 1.0); }'].join('\n'),
      }));
      sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

      const hemi = new T.HemisphereLight(0xffffff, 0x88aa66, 0.9); scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 1.6);
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -5; sun.shadow.camera.right = 5; sun.shadow.camera.top = 5; sun.shadow.camera.bottom = -5; sun.shadow.camera.near = 1; sun.shadow.camera.far = 50; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
      sun.target.position.set(0, 1, 0); scene.add(sun, sun.target);
      const fill = new T.DirectionalLight(0xfff0e6, 0.5); scene.add(fill, fill.target);

      // ---- the pond: reflects the sky, with slow ripples; things above it are mirrored underneath ----
      const BANK = -3.9;
      const water = new T.Mesh(new T.PlaneGeometry(160, 60), new T.ShaderMaterial({
        uniforms: skyU, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: ['uniform vec3 uDeep; uniform vec3 uFog; varying vec3 vW;', NOISE, SKYFN, 'void main() {',
          '  vec3 v = normalize(vW - cameraPosition); vec3 r = vec3(v.x, -v.y, v.z);',
          '  r.y += (vnoise(vec2(vW.x * 0.7, vW.z * 3.5 + uT * 0.2)) - 0.5) * 0.14; r = normalize(r);',
          '  vec3 c = mix(skyCol(r), uDeep, 0.3);',
          '  c = mix(c, uCloud, smoothstep(0.62, 0.9, vnoise(vec2(vW.x * 0.35, vW.z * 5.0 - uT * 0.15))) * 0.3);',
          '  float fg = 1.0 - exp(-length(vW - cameraPosition) * 0.012);',
          '  gl_FragColor = vec4(mix(c, uFog, fg * 0.6), 0.7); }'].join('\n'),
      }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, 0, BANK - 30); water.renderOrder = 5; scene.add(water);
      const above = new T.Group(); scene.add(above);

      // ---- near bank and the round terrace the couple dance on ----
      const grassTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#5f9a48'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 900; i++) { g.fillStyle = ['#4d8a3e', '#79b052', '#8fbf5a', '#3f7a3c', '#a9c964'][i % 5]; g.fillRect(R(0, 256), R(0, 256), R(3, 9), R(6, 16)); }
        for (let i = 0; i < 90; i++) { g.fillStyle = ['#f6e27a', '#f4f0f0', '#e79ac0', '#b79ae8'][i % 4]; g.beginPath(); g.arc(R(0, 256), R(0, 256), R(2, 4), 0, 6.3); g.fill(); }
        const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(26, 12); return t; })();
      const bank = new T.Mesh(new T.PlaneGeometry(90, 40), new T.MeshLambertMaterial({ map: grassTex }));
      bank.rotation.x = -Math.PI / 2; bank.position.set(0, 0.1, BANK + 20); bank.receiveShadow = true; scene.add(bank);
      const terrace = new T.Mesh(new T.CylinderGeometry(3.3, 3.4, 0.16, 48), lam(0xe9dfc6));
      terrace.position.set(0, 0.06, 0); terrace.receiveShadow = true; scene.add(terrace);
      const rimStones = new T.Mesh(new T.TorusGeometry(3.3, 0.09, 6, 48), lam(0xcfc3a8)); rimStones.rotation.x = Math.PI / 2; rimStones.position.y = 0.14; scene.add(rimStones);

      // ---- far bank: round trees, a row of poplars, hazy hills ----
      const farBank = new T.Mesh(new T.PlaneGeometry(160, 40), lam(0x6fa050));
      farBank.rotation.x = -Math.PI / 2; farBank.position.set(0, 0.1, -51); scene.add(farBank);
      const NT = 46, trees = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshLambertMaterial({ color: 0xffffff }), NT);
      const TREEC = [0x4f8a52, 0x5f9a62, 0x3f7a5a, 0xe8b4c6, 0x5a9080, 0x7aa868, 0x4a8468, 0xf2e0e4, 0x8fae6a];
      for (let i = 0; i < NT; i++) { const sy = R(2.6, 5.6); dm.position.set(R(-36, 36), sy * 0.8, R(-32, -39)); dm.rotation.set(0, R(0, 6), 0); dm.scale.set(R(2.4, 4.6), sy, R(2.4, 4.6)); dm.updateMatrix(); trees.setMatrixAt(i, dm.matrix); trees.setColorAt(i, col.copy(C(TREEC[i % TREEC.length]))); }
      above.add(trees);
      const NP = 30, poplars = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshLambertMaterial({ color: 0xffffff }), NP);
      for (let i = 0; i < NP; i++) { const h = R(6.5, 9.5); dm.position.set(-34 + i * 2.35 + R(-0.3, 0.3), h, -43); dm.rotation.set(0, 0, 0); dm.scale.set(0.85, h, 0.85); dm.updateMatrix(); poplars.setMatrixAt(i, dm.matrix); poplars.setColorAt(i, col.copy(C(i % 3 === 0 ? 0x6f9f58 : 0x558a5a))); }
      above.add(poplars);
      const hillMat = new T.MeshBasicMaterial({ color: 0xffffff, fog: false });
      { const N = 120, W = 300, pos = [], idx = [];
        for (let i = 0; i <= N; i++) { const x = -W / 2 + (W * i) / N, h = 9 + 5 * (0.6 * Math.sin(x * 0.03 + 1) + 0.4 * Math.sin(x * 0.071 + 4)); pos.push(x, -2, -90, x, h, -90); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
        const m = new T.Mesh(g, hillMat); m.frustumCulled = false; above.add(m); }

      // ---- the arched footbridge ----
      const SPAN = 6.4, RISE = 1.55, BZ = -10.5, BW = 1.5, NS = 26, boxes = [];
      const by = (x) => 0.3 + RISE * (1 - (x / SPAN) * (x / SPAN));
      for (let i = 0; i < NS; i++) {
        const x0 = -SPAN + (2 * SPAN * i) / NS, x1 = -SPAN + (2 * SPAN * (i + 1)) / NS, xm = (x0 + x1) / 2, ym = (by(x0) + by(x1)) / 2, ang = Math.atan2(by(x1) - by(x0), x1 - x0), len = Math.hypot(x1 - x0, by(x1) - by(x0)) * 1.05;
        boxes.push([xm, ym, BZ, ang, len, 0.13, BW]);
        [-1, 1].forEach((sd) => { const z = BZ + (sd * BW) / 2; boxes.push([xm, ym + 1.0, z, ang, len, 0.08, 0.08], [xm, ym + 0.55, z, ang, len, 0.05, 0.05], [x0, by(x0) + 0.5, z, 0, 0.09, 1.02, 0.09]); });
      }
      const bridge = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), lam(0x4f9a84), boxes.length);
      boxes.forEach((b, i) => { dm.position.set(b[0], b[1], b[2]); dm.rotation.set(0, 0, b[3]); dm.scale.set(b[4], b[5], b[6]); dm.updateMatrix(); bridge.setMatrixAt(i, dm.matrix); });
      above.add(bridge);

      // ---- weeping willows: curtains of hanging strands ----
      const strands = [];
      const willow = (x, z, H, rad, n) => {
        const trunk = new T.Mesh(new T.CylinderGeometry(0.16, 0.34, H - 0.6, 7), lam(0x5a4632)); trunk.position.set(x, (H - 0.6) / 2, z); trunk.rotation.z = 0.08; above.add(trunk);
        for (let i = 0; i < n; i++) { const a = R(0, 6.2832), k = Math.sqrt(R(0, 1)), rr = rad * k, top = H - k * k * 1.3, len = R(0.55, 1) * (H - 0.7) * (0.4 + 0.6 * k); strands.push([x + Math.cos(a) * rr, top - len / 2, z + Math.sin(a) * rr, len, R(0, 3.14)]); }
      };
      willow(-7.4, -5.2, 7.6, 3.0, 430); willow(7.2, -8.6, 6.8, 2.8, 400); willow(-13, -26, 7.5, 3.2, 260);
      const strandMesh = new T.InstancedMesh(new T.PlaneGeometry(0.16, 1), new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide }), strands.length);
      const WILC = [0x7fa04e, 0x6a9450, 0x93ae5c, 0x587f4a, 0xa6b868, 0x5f8a5e];
      strands.forEach((s, i) => { dm.position.set(s[0], s[1], s[2]); dm.rotation.set(0, s[4], 0); dm.scale.set(1, s[3], 1); dm.updateMatrix(); strandMesh.setMatrixAt(i, dm.matrix); strandMesh.setColorAt(i, col.copy(C(WILC[i % WILC.length]))); });
      above.add(strandMesh);

      // ---- paper lanterns on the bridge and in the willows: they glow at dusk and show in the water ----
      const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,236,170,1)'); r.addColorStop(0.3, 'rgba(255,170,80,0.55)'); r.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
      const glowMat = new T.SpriteMaterial({ map: glowTex, color: 0xffb468, blending: T.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0 });
      const lanternMat = new T.MeshBasicMaterial({ color: 0xffffff, fog: false });
      const lanternSpots = [];
      for (let i = 1; i < NS; i += 3) { const x = -SPAN + (2 * SPAN * i) / NS; lanternSpots.push([x, by(x) + 1.45, BZ + BW / 2], [x, by(x) + 1.45, BZ - BW / 2]); }
      [[-6.0, 3.6, -4.2], [-8.1, 3.2, -3.6], [-6.7, 4.2, -6.4], [6.0, 3.3, -7.4], [8.1, 3.7, -9.2], [6.8, 4.3, -10.0]].forEach((p) => lanternSpots.push(p));
      lanternSpots.forEach((p) => { const m = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), lanternMat); m.position.set(p[0], p[1], p[2]); m.scale.y = 1.25; above.add(m); const s = new T.Sprite(glowMat); s.position.copy(m.position); s.scale.setScalar(1.35); above.add(s); });

      const below = above.clone(true); below.scale.y = -1; scene.add(below);

      // ---- water lilies ----
      const pads = [], blooms = [];
      for (let c = 0; c < 30; c++) {
        const cx = R(-11, 11), cz = R(BANK - 1.2, BANK - 23), n = Math.floor(R(9, 22));
        for (let i = 0; i < n; i++) { const a = R(0, 6.2832), r = Math.sqrt(R(0, 1)) * R(1.0, 2.1), x = cx + Math.cos(a) * r * 1.5, z = cz + Math.sin(a) * r * 0.75, s = R(0.2, 0.46); pads.push([x, z, s]); if (R(0, 1) < 0.3) blooms.push([x + R(-0.1, 0.1), z + R(-0.1, 0.1), s]); }
      }
      // a thick raft of lilies where the camera comes to rest at the end
      for (let i = 0; i < 70; i++) { const a = R(0, 6.2832), r = Math.sqrt(R(0, 1)), x = Math.cos(a) * r * 2.6, z = -7.4 + Math.sin(a) * r * 1.5, s = R(0.14, 0.3); pads.push([x, z, s]); if (R(0, 1) < 0.65) blooms.push([x + R(-0.08, 0.08), z + R(-0.08, 0.08), s]); }
      const padMesh = new T.InstancedMesh(new T.CircleGeometry(1, 12), new T.MeshLambertMaterial({ color: 0xffffff }), pads.length);
      const PADC = [0x4f9450, 0x6aa85c, 0x3f8452, 0x7fb264, 0x86905a];
      pads.forEach((p, i) => { dm.position.set(p[0], 0.02 + (i % 5) * 0.002, p[1]); dm.rotation.set(-Math.PI / 2, 0, R(0, 6)); dm.scale.setScalar(p[2]); dm.updateMatrix(); padMesh.setMatrixAt(i, dm.matrix); padMesh.setColorAt(i, col.copy(C(PADC[i % PADC.length]))); });
      padMesh.renderOrder = 6; scene.add(padMesh);
      const bloomMesh = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshLambertMaterial({ color: 0xffffff }), blooms.length);
      const BLC = [0xf7a8c4, 0xfff3f0, 0xf58ab0, 0xffe9a8];
      blooms.forEach((p, i) => { dm.position.set(p[0], 0.09, p[1]); dm.rotation.set(0, 0, 0); dm.scale.set(p[2] * 0.42, p[2] * 0.3, p[2] * 0.42); dm.updateMatrix(); bloomMesh.setMatrixAt(i, dm.matrix); bloomMesh.setColorAt(i, col.copy(C(BLC[i % BLC.length]))); });
      bloomMesh.renderOrder = 7; scene.add(bloomMesh);

      // ---- irises and reeds along the water's edge ----
      const NR = 420, reeds = new T.InstancedMesh(new T.ConeGeometry(0.035, 1, 4), new T.MeshLambertMaterial({ color: 0xffffff }), NR), irisAt = [];
      for (let i = 0; i < NR; i++) {
        let x = R(-13, 13); const z = BANK + R(-0.5, 0.5), h = R(0.5, 1.25);
        dm.position.set(x, 0.1 + h / 2, z); dm.rotation.set(R(-0.14, 0.14), 0, R(-0.14, 0.14)); dm.scale.set(1, h, 1); dm.updateMatrix(); reeds.setMatrixAt(i, dm.matrix);
        reeds.setColorAt(i, col.copy(C([0x4f8f46, 0x6aa64e, 0x3f7a40][i % 3])));
        if (i % 5 === 0) irisAt.push([x, 0.1 + h, z]);
      }
      scene.add(reeds);
      const iris = new T.InstancedMesh(new T.SphereGeometry(0.085, 6, 5), new T.MeshLambertMaterial({ color: 0xffffff }), irisAt.length);
      irisAt.forEach((p, i) => { dm.position.set(p[0], p[1], p[2]); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1.4, 1); dm.updateMatrix(); iris.setMatrixAt(i, dm.matrix); iris.setColorAt(i, col.copy(C([0x7a5fd0, 0x9a78e0, 0x5a48b8, 0xf2d85a][i % 4]))); });
      scene.add(iris);

      // ---- the couple ----
      const fig = window.WeddingFigures.create(T, { anisotropy: 2, hemRadius: 0.48, loop: false, textures: {
        groomBody: 'img/groom_body_color.webp', groomHead: 'img/groom_head_brown.webp',
        brideBody: 'img/bride_body_white2.webp', brideHead: 'img/bride_head_brown.webp' } });
      fig.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      fig.group.position.y = 0.14;
      scene.add(fig.group);

      const sunDir = V(), tmp = new T.Color();
      return {
        fig,
        orbit: { from: 0.55, to: -0.5, dist: 5.1, camY: 2.0, lookY: 1.1, fov: 42 },
        // views for the small pictures on the page: c is the story chapter whose light they take, f the height of the view in degrees
        shots: {
          bridge: { c: 2, p: V(0.6, 1.5, -4.4), l: V(0, 1.25, -10.5), f: 26 },
          lanterns: { c: 4, p: V(-0.8, 1.4, -4.4), l: V(0, 2.0, -10.5), f: 36 },
          raft: { c: 0, p: V(0, 3.2, -5.0), l: V(0, 0, -7.7), f: 38 },
        },
        keys: [
          { c: 2, p: V(0, 3.9, 8.8), l: V(0, 1.6, -4), f: 52 },
          { c: 3, p: V(3.6, 2.6, 7.6), l: V(-0.9, 1.6, -4), f: 48 },
          { c: 4, p: V(0, 3.2, 9.4), l: V(0, 1.8, -4), f: 54 },
          // the ending: out over the water, looking down on the lilies as the painting lifts off
          { c: 4.35, p: V(0, 6.2, 3.5), l: V(0, 0.6, -5), f: 52 },
          { c: 4.72, p: V(0, 3.2, -5.2), l: V(0, -0.2, -11.5), f: 50 },
          { c: 6, p: V(0, 3.2, -5.4), l: V(0, -0.2, -11.7), f: 50 },
        ],
        update(t, cs, camPos, cen) {
          // after the dance till dawn, morning light returns for the invitation card
          const dawn = sm(4.1, 4.6, cs), tod = sm(1.15, 1.9, cs) + sm(2.2, 2.9, cs) + sm(3.2, 3.9, cs), [A, B, k] = pick(tod), dusk = sm(2.4, 3, tod) * (1 - dawn);
          skyU.uT.value = t;
          const M0 = PAL[0];
          ['top', 'hor', 'cloud', 'deep', 'fog', 'glow'].forEach((key) => { skyU['u' + key.charAt(0).toUpperCase() + key.slice(1)].value.copy(A[key]).lerp(B[key], k).lerp(M0[key], dawn); });
          scene.fog.color.copy(skyU.uFog.value).convertSRGBToLinear();
          hillMat.color.copy(skyU.uTop.value).lerp(skyU.uHor.value, 0.55).convertSRGBToLinear();
          sunDir.copy(A.dir).lerp(B.dir, k).lerp(M0.dir, dawn).normalize(); skyU.uSun.value.copy(sunDir);
          sun.position.copy(sunDir).multiplyScalar(22); sun.color.copy(A.sun).lerp(B.sun, k).lerp(M0.sun, dawn); sun.intensity = lerp(lerp(A.sunI, B.sunI, k), M0.sunI, dawn);
          hemi.color.copy(A.hs).lerp(B.hs, k).lerp(M0.hs, dawn); hemi.groundColor.copy(A.hg).lerp(B.hg, k).lerp(M0.hg, dawn); hemi.intensity = lerp(lerp(A.hI, B.hI, k), M0.hI, dawn);
          fill.position.copy(camPos); fill.target.position.copy(cen); fill.intensity = lerp(0.5, 0.3, dusk);
          glowMat.opacity = dusk * (0.85 + 0.1 * Math.sin(t * 3.1));
          lanternMat.color.copy(tmp.set(0xb8563a)).lerp(col.set(0xffd9a0), dusk);
        },
        dispose() { grassTex.dispose(); glowTex.dispose(); },
      };
    }
  }

  function start(root) {
    const T = window.THREE, P = window.WeddingPaint, stage = root.querySelector('[data-stage]'), canvas = root.querySelector('canvas[data-scene]');
    if (!T || !P || !window.WeddingFigures || !window.WeddingModels || !window.WeddingMotion || !stage || !canvas) return false;
    try { new Story()._build(canvas, root, stage, T, P); return true; } catch (e) { console.error('[vjencanje] the painted story could not start', e); return false; }
  }
  window.WeddingStory = { start };
})();
