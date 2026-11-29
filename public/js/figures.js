/* Realistic dancing couple for the wedding invitation (three.js r128 global THREE).
   Needs window.WeddingModels (models.js: two skinned characters) and window.WeddingMotion (motion.js: recorded partner dance).
   WeddingFigures.create(T, { textures, loop }) returns
     { group, groom, bride, skirt, step(dt, rate), seek(seconds), centroid, bonePos(di, boneName, outVector3), dress } */
(function () {
  const lerp = (a, b, k) => a + (b - a) * k;
  const sm = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const b64 = (s) => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };

  // CMU bone -> character bone, and whether to align the limb direction between the two rest poses.
  const MAP = [
    ['Bip01_Pelvis', 'root', null], ['Bip01_Spine', 'root', null], ['Bip01_Spine1', 'upperback', null], ['Bip01_Spine2', 'thorax', null],
    ['Bip01_Neck', 'upperneck', null], ['Bip01_Head', 'head', null],
    ['Bip01_L_Clavicle', 'lclavicle', null], ['Bip01_L_UpperArm', 'lhumerus', 'Bip01_L_Forearm'], ['Bip01_L_Forearm', 'lradius', 'Bip01_L_Hand'], ['Bip01_L_Hand', 'lhand', 'Bip01_L_Finger2'],
    ['Bip01_R_Clavicle', 'rclavicle', null], ['Bip01_R_UpperArm', 'rhumerus', 'Bip01_R_Forearm'], ['Bip01_R_Forearm', 'rradius', 'Bip01_R_Hand'], ['Bip01_R_Hand', 'rhand', 'Bip01_R_Finger2'],
    ['Bip01_L_Thigh', 'lfemur', 'Bip01_L_Calf'], ['Bip01_L_Calf', 'ltibia', 'Bip01_L_Foot'], ['Bip01_L_Foot', 'lfoot', null], ['Bip01_L_Toe0', 'ltoes', null],
    ['Bip01_R_Thigh', 'rfemur', 'Bip01_R_Calf'], ['Bip01_R_Calf', 'rtibia', 'Bip01_R_Foot'], ['Bip01_R_Foot', 'rfoot', null], ['Bip01_R_Toe0', 'rtoes', null],
  ];

  function buildCharacter(T, data, tex, o) {
    const n = data.count;
    const p16 = new Int16Array(b64(data.pos).buffer), n8 = new Int8Array(b64(data.nor).buffer), uv16 = new Uint16Array(b64(data.uv).buffer);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    for (let i = 0; i < n * 3; i++) { pos[i] = p16[i] * data.posScale; nor[i] = n8[i] / 127; }
    for (let i = 0; i < n * 2; i++) uv[i] = uv16[i] / 65535;
    const sw8 = b64(data.skinWeight), sw = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) sw[i] = sw8[i] / 255;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(Array.from(b64(data.skinIndex)), 4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    if (data.index) { const ib = b64(data.index); geo.setIndex(new T.BufferAttribute(new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2), 1)); }
    let start = 0;
    data.groups.forEach((c, mi) => { geo.addGroup(start, c, mi); start += c; });
    geo.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 4);

    const bones = data.bones.map((b) => { const bone = new T.Bone(); bone.name = b.name; return bone; });
    const restW = data.bones.map((b) => new T.Quaternion(b.quat[0], b.quat[1], b.quat[2], b.quat[3]));
    const restP = data.bones.map((b) => new T.Vector3(b.pos[0], b.pos[1], b.pos[2]));
    const inverses = [], one = new T.Vector3(1, 1, 1);
    const restLocalQ = [];
    data.bones.forEach((b, i) => {
      inverses.push(new T.Matrix4().compose(restP[i], restW[i], one).invert());
      if (b.parent >= 0) {
        const pq = restW[b.parent].clone().invert();
        bones[i].position.copy(restP[i]).sub(restP[b.parent]).applyQuaternion(pq);
        bones[i].quaternion.copy(pq).multiply(restW[i]);
        bones[b.parent].add(bones[i]);
      } else { bones[i].position.copy(restP[i]); bones[i].quaternion.copy(restW[i]); }
      restLocalQ.push(bones[i].quaternion.clone());
    });
    const byName = {};
    data.bones.forEach((b, i) => { byName[b.name] = i; });
    // hierarchy order
    const order = [], seen = new Array(bones.length).fill(false);
    const visit = (i) => { if (seen[i]) return; const p = data.bones[i].parent; if (p >= 0) visit(p); seen[i] = true; order.push(i); };
    for (let i = 0; i < bones.length; i++) visit(i);

    const mk = (map, normalMap, extra) => {
      const m = new T.MeshStandardMaterial(Object.assign({ map, normalMap, roughness: 0.72, metalness: 0, skinning: true }, extra || {}));
      if (normalMap) m.normalScale = new T.Vector2(0.8, 0.8);
      return m;
    };
    const mats = [
      mk(tex.body, tex.bodyN, o.bodyMaterial),
      mk(tex.head, tex.headN, Object.assign({ roughness: 0.6 }, o.headMaterial || {})),
      mk(tex.hair, null, Object.assign({ transparent: false, alphaTest: 0.42, side: T.DoubleSide, roughness: 0.55 }, o.hairMaterial || {})),
    ];
    if (data.hideHairCards) mats[2].visible = false;
    const mesh = new T.SkinnedMesh(geo, mats);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const rootIdx = data.bones.findIndex((b) => b.parent < 0);
    const holder = new T.Group();
    holder.add(bones[rootIdx]);
    holder.add(mesh);
    mesh.bind(new T.Skeleton(bones, inverses), new T.Matrix4());

    // fingers: two poses per joint, relaxed (gently curled, fingers together) and a soft grip for holding hands
    const dirOf = (a, b) => restP[byName[b]].clone().sub(restP[byName[a]]).normalize();
    const gripLocalQ = restLocalQ.map(() => null), fingerSide = {};
    ['L', 'R'].forEach((side) => {
      const hand = 'Bip01_' + side + '_Hand';
      if (byName[hand] == null) return;
      const palm = new T.Vector3().crossVectors(dirOf(hand, 'Bip01_' + side + '_Finger1'), dirOf(hand, 'Bip01_' + side + '_Finger4')).normalize();
      const inward = new T.Vector3(side === 'L' ? -0.5 : 0.5, -0.85, 0).normalize();
      if (palm.dot(inward) < 0) palm.negate();
      const F = (f, seg) => 'Bip01_' + side + '_Finger' + f + seg;
      const middle = byName[F(2, '1')] != null ? dirOf(F(2, ''), F(2, '1')) : null;
      for (let f = 0; f <= 4; f++) {
        ['', '1', '2'].forEach((seg, si) => {
          const name = F(f, seg), i = byName[name];
          if (i == null) return;
          const next = F(f, si === 0 ? '1' : '2');
          const d = si < 2 && byName[next] != null ? dirOf(name, next) : dirOf(F(f, '1'), name);
          const axis = new T.Vector3().crossVectors(d, palm).normalize();
          // bring the fingers side by side instead of fanned out
          const close = new T.Quaternion();
          if (si === 0 && f > 0 && middle) close.slerp(new T.Quaternion().setFromUnitVectors(d, middle), 0.65);
          const base = restLocalQ[i].clone(), inv = restW[i].clone().invert();
          const make = (ang) => base.clone().multiply(inv.clone().multiply(new T.Quaternion().setFromAxisAngle(axis, ang).multiply(close)).multiply(restW[i]));
          const relaxed = (f === 0 ? 0.14 : 0.36 + f * 0.05) * (si === 0 ? 0.8 : 1);
          restLocalQ[i] = make(relaxed); gripLocalQ[i] = make(relaxed + (f === 0 ? 0.25 : 0.5)); fingerSide[i] = side;
        });
      }
    });

    // a bun at the back of the head, riding on the head bone
    if (data.bun) {
      const hc = document.createElement('canvas'); hc.width = 128; hc.height = 64; const hx = hc.getContext('2d'); hx.fillStyle = '#2c1a0f'; hx.fillRect(0, 0, 128, 64);
      for (let i = 0; i < 260; i++) { hx.strokeStyle = ['#1f120a', '#3a2414', '#4c301b', '#27170c', '#5a3a22'][i % 5]; hx.lineWidth = 0.6 + (i % 3) * 0.5; const y0 = (i * 37) % 64; hx.beginPath(); hx.moveTo(0, y0); hx.bezierCurveTo(40, y0 + ((i * 13) % 9) - 4, 90, y0 + ((i * 7) % 9) - 4, 128, y0); hx.stroke(); }
      const htex = new T.CanvasTexture(hc); htex.encoding = T.sRGBEncoding; htex.wrapS = htex.wrapT = T.RepeatWrapping; htex.repeat.set(2, 1);
      const bun = new T.Mesh(new T.SphereGeometry(data.bun.r, 20, 14), new T.MeshStandardMaterial({ map: htex, roughness: 0.6 }));
      const hi = byName.Bip01_Head, hq = restW[hi].clone().invert();
      bun.position.fromArray(data.bun.pos).sub(restP[hi]).applyQuaternion(hq); bun.quaternion.copy(hq); bun.scale.fromArray(data.bun.scale);
      bones[hi].add(bun);
    }
    return { holder, mesh, mats, bones, byName, restW, restP, restLocalQ, gripLocalQ, fingerSide, order, rootIdx, parents: data.bones.map((b) => b.parent) };
  }

  function create(T, opts) {
    const o = Object.assign({ textures: {}, anisotropy: 4, loop: true }, opts || {});
    const M = window.WeddingMotion, models = window.WeddingModels;
    const NB = M.bones.length, NF = M.frames, LEN = (NF - 1) / M.fps, XF = 2.0, LOOP = LEN - XF;
    const mIdx = {};
    M.bones.forEach((b, i) => { mIdx[b] = i; });
    const loader = new T.TextureLoader();
    let pending = 0, resolveReady;
    const ready = new Promise((res) => { resolveReady = res; });
    const load = (url, srgb) => {
      if (!url) return null;
      pending++;
      const done = () => { pending--; if (pending === 0) resolveReady(); };
      const t = loader.load(url, done, undefined, done);
      if (srgb) t.encoding = T.sRGBEncoding;
      t.anisotropy = o.anisotropy;
      return t;
    };
    const X = o.textures;
    const group = new T.Group();
    const chars = [
      buildCharacter(T, models.groom, { body: load(X.groomBody, true), bodyN: load(X.groomBodyN), head: load(X.groomHead, true), headN: load(X.groomHeadN), hair: load(X.groomHair, true) }, o.groom || {}),
      buildCharacter(T, models.bride, { body: load(X.brideBody, true), bodyN: load(X.brideBodyN), head: load(X.brideHead, true), headN: load(X.brideHeadN), hair: load(X.brideHair, true) }, o.bride || {}),
    ];
    if (pending === 0) resolveReady();
    const keys = ['groom', 'bride'];
    const dancers = chars.map((c, di) => {
      const md = M[keys[di]];
      const r16 = new Int16Array(b64(md.root).buffer), q16 = new Int16Array(b64(md.quat).buffer);
      const root = new Float32Array(r16.length), quat = new Float32Array(q16.length);
      for (let i = 0; i < r16.length; i++) root[i] = r16[i] / 1000;
      for (let i = 0; i < q16.length; i++) quat[i] = q16[i] / 32767;
      // limb direction alignment between the two rest poses
      const fix = c.bones.map(() => null), src = c.bones.map(() => -1);
      MAP.forEach(([bn, mb, child]) => {
        const i = c.byName[bn];
        if (i == null) return;
        src[i] = mIdx[mb];
        const f = c.restW[i].clone();
        if (child) {
          const dt = c.restP[c.byName[child]].clone().sub(c.restP[i]).normalize();
          const dc = new T.Vector3().fromArray(md.restDir[mb]).normalize();
          f.premultiply(new T.Quaternion().setFromUnitVectors(dt, dc));
        }
        fix[i] = f;
      });
      // heights: standing hip height of the recorded dancer and of the character
      const ys = [];
      for (let f = 0; f < NF; f += 3) ys.push(root[f * 3 + 1]);
      ys.sort((a, b) => a - b);
      const stand = ys[Math.floor(ys.length * 0.9)];
      const pelvis = c.byName.Bip01_Pelvis;
      const sY = c.restP[pelvis].y / stand;
      const R = md.restPos, sub = (a, b) => [R[a][0] - R[b][0], R[a][1] - R[b][1], R[a][2] - R[b][2]];
      const legs = ['l', 'r'].map((s) => ({
        hip: R[s + 'hipjoint'], thigh: sub(s + 'femur', s + 'hipjoint'), shin: sub(s + 'tibia', s + 'femur'), foot: sub(s + 'foot', s + 'tibia'), toe: sub(s + 'toes', s + 'foot'),
        q: [mIdx[s + 'femur'], mIdx[s + 'tibia'], mIdx[s + 'foot'], mIdx[s + 'toes']],
        tFoot: c.byName['Bip01_' + s.toUpperCase() + '_Foot'], tToe: c.byName['Bip01_' + s.toUpperCase() + '_Toe0'],
      }));
      const d = { c, root, quat, fix, src, sY, legs, pose: new Float32Array(NB * 4), poseB: new Float32Array(NB * 4), rootPos: [0, 0, 0], rootB: [0, 0, 0], worldQ: c.bones.map(() => new T.Quaternion()), ankleMin: 0, toeMin: 0, yaw: 0, yawRate: 0, vx: 0, vz: 0, px: 0, pz: 0 };
      group.add(c.holder);
      return d;
    });
    const sXZ = (dancers[0].sY + dancers[1].sY) / 2;

    // Pose at a time in the recording: a smooth curve (Catmull-Rom) through the four frames around it.
    const sample = (d, sec, outQ, outR) => {
      const fpos = Math.max(0, Math.min(NF - 1, sec * M.fps)), f1 = Math.floor(fpos), k = fpos - f1, k2 = k * k, k3 = k2 * k;
      const F = [Math.max(0, f1 - 1), f1, Math.min(NF - 1, f1 + 1), Math.min(NF - 1, f1 + 2)];
      const W = [-0.5 * k3 + k2 - 0.5 * k, 1.5 * k3 - 2.5 * k2 + 1, -1.5 * k3 + 2 * k2 + 0.5 * k, 0.5 * k3 - 0.5 * k2], q = d.quat;
      for (let i = 0; i < NB; i++) {
        const o1 = (F[1] * NB + i) * 4, oo = i * 4; let x = 0, y = 0, z = 0, w = 0;
        for (let j = 0; j < 4; j++) {
          const o = (F[j] * NB + i) * 4, s = q[o] * q[o1] + q[o + 1] * q[o1 + 1] + q[o + 2] * q[o1 + 2] + q[o + 3] * q[o1 + 3] < 0 ? -W[j] : W[j];
          x += q[o] * s; y += q[o + 1] * s; z += q[o + 2] * s; w += q[o + 3] * s;
        }
        const l = Math.hypot(x, y, z, w) || 1;
        outQ[oo] = x / l; outQ[oo + 1] = y / l; outQ[oo + 2] = z / l; outQ[oo + 3] = w / l;
      }
      for (let i = 0; i < 3; i++) outR[i] = W[0] * d.root[F[0] * 3 + i] + W[1] * d.root[F[1] * 3 + i] + W[2] * d.root[F[2] * 3 + i] + W[3] * d.root[F[3] * 3 + i];
    };
    const poseAt = (d, u) => {
      sample(d, u, d.pose, d.rootPos);
      if (o.loop && u < XF) {
        sample(d, u + LOOP, d.poseB, d.rootB);
        const k = sm(0, XF, u), p = d.pose, pb = d.poseB;
        for (let i = 0; i < NB; i++) {
          const oo = i * 4;
          const s = p[oo] * pb[oo] + p[oo + 1] * pb[oo + 1] + p[oo + 2] * pb[oo + 2] + p[oo + 3] * pb[oo + 3] < 0 ? -1 : 1;
          let x = lerp(pb[oo], p[oo] * s, k), y = lerp(pb[oo + 1], p[oo + 1] * s, k), z = lerp(pb[oo + 2], p[oo + 2] * s, k), w = lerp(pb[oo + 3], p[oo + 3] * s, k);
          const l = Math.hypot(x, y, z, w) || 1;
          p[oo] = x / l; p[oo + 1] = y / l; p[oo + 2] = z / l; p[oo + 3] = w / l;
        }
        for (let i = 0; i < 3; i++) d.rootPos[i] = lerp(d.rootB[i], d.rootPos[i], k);
      }
    };
    // recorded foot clearance above the recorded floor
    const tq = new T.Quaternion(), tv = new T.Vector3(), tw = new T.Vector3();
    const rot = (d, bi, v, out) => { tq.set(d.pose[bi * 4], d.pose[bi * 4 + 1], d.pose[bi * 4 + 2], d.pose[bi * 4 + 3]); return out.set(v[0], v[1], v[2]).applyQuaternion(tq); };
    const feetY = (d) => {
      const out = [];
      d.legs.forEach((lg) => {
        let y = d.rootPos[1] + rot(d, 0, lg.hip, tv).y;
        y += rot(d, lg.q[0], lg.thigh, tv).y; y += rot(d, lg.q[1], lg.shin, tv).y;
        const ankle = y;
        y += rot(d, lg.q[2], lg.foot, tv).y;
        const ball = y;
        out.push(ankle, ball);
      });
      return out;
    };
    dancers.forEach((d) => {
      let am = 1e9, tm = 1e9;
      for (let f = 0; f < NF; f += 4) { sample(d, f / M.fps, d.pose, d.rootPos); const fy = feetY(d); am = Math.min(am, fy[0], fy[2]); tm = Math.min(tm, fy[1], fy[3]); }
      d.ankleMin = am; d.toeMin = tm;
    });

    const inv = new T.Quaternion(), mq = new T.Quaternion(), gq = new T.Quaternion();
    const applyPose = (d) => {
      const c = d.c;
      for (const i of c.order) {
        const p = c.parents[i], w = d.worldQ[i];
        if (d.ov && d.ov[i]) w.copy(d.ov[i]);
        else if (d.src[i] >= 0) { const s = d.src[i] * 4; mq.set(d.pose[s], d.pose[s + 1], d.pose[s + 2], d.pose[s + 3]); w.copy(mq).multiply(d.fix[i]); }
        else if (p >= 0) { const g = d.grip && c.fingerSide[i] ? d.grip[c.fingerSide[i]] : 0; w.copy(d.worldQ[p]).multiply(g > 0.001 ? gq.copy(c.restLocalQ[i]).slerp(c.gripLocalQ[i], g) : c.restLocalQ[i]); }
        else w.copy(c.restW[i]);
        if (p >= 0) c.bones[i].quaternion.copy(inv.copy(d.worldQ[p]).invert()).multiply(w);
        else c.bones[i].quaternion.copy(w);
      }
      const rootBone = c.bones[c.rootIdx];
      rootBone.position.set(d.rootPos[0] * sXZ, d.rootPos[1] * d.sY, d.rootPos[2] * sXZ);
      c.holder.updateMatrixWorld(true);
      // keep the feet on the floor the way the recording does
      const fy = feetY(d);
      const want = Math.max(0, Math.min(fy[0] - d.ankleMin, fy[2] - d.ankleMin, fy[1] - d.toeMin, fy[3] - d.toeMin)) * d.sY;
      let have = 1e9;
      d.legs.forEach((lg) => {
        have = Math.min(have, tw.setFromMatrixPosition(c.bones[lg.tFoot].matrixWorld).y - group.position.y - c.restP[lg.tFoot].y);
        have = Math.min(have, tw.setFromMatrixPosition(c.bones[lg.tToe].matrixWorld).y - group.position.y - c.restP[lg.tToe].y);
      });
      rootBone.position.y += want - have;
      c.holder.updateMatrixWorld(true);
    };

    // ---- the gown skirt: rings that follow the hips with delay, flare when she turns, and wrap around the legs ----
    const RINGS = 26, SEG = 72;
    const skGeo = new T.BufferGeometry();
    const skPos = new Float32Array(RINGS * SEG * 3);
    skGeo.setAttribute('position', new T.BufferAttribute(skPos, 3));
    const idx = [];
    for (let k = 0; k < RINGS - 1; k++) for (let j = 0; j < SEG; j++) {
      const a = k * SEG + j, b = k * SEG + (j + 1) % SEG, c2 = (k + 1) * SEG + j, d2 = (k + 1) * SEG + (j + 1) % SEG;
      idx.push(a, c2, b, b, c2, d2);
    }
    skGeo.setIndex(idx);
    skGeo.boundingSphere = new T.Sphere(new T.Vector3(0, 0.6, 0), 6);
    const skMat = new T.MeshPhysicalMaterial(Object.assign({ color: 0xf6f1ea, roughness: 0.5, metalness: 0, side: T.DoubleSide, sheen: new T.Color(0xffffff) }, o.skirtMaterial || {}));
    const skirt = new T.Mesh(skGeo, skMat);
    skirt.castShadow = true; skirt.receiveShadow = true; skirt.frustumCulled = false;
    group.add(skirt);
    const ring = [], ease = new Float32Array(RINGS * SEG * 3);
    for (let k = 0; k < RINGS; k++) ring.push({ x: 0, z: 0, yaw: 0, init: false });
    const dress = { flare: 0, hemR: 0.6, hemX: 0, hemZ: 0, yaw: 0, waistY: 1 };
    const capA = new T.Vector3(), capB = new T.Vector3(), wp = new T.Vector3(), sp = new T.Vector3(), up = new T.Vector3();
    const updateSkirt = (dt) => {
      const d = dancers[1], c = d.c, gy = group.position.y;
      wp.setFromMatrixPosition(c.bones[c.byName.Bip01_Pelvis].matrixWorld);
      sp.setFromMatrixPosition(c.bones[c.byName.Bip01_Spine1].matrixWorld);
      up.copy(sp).sub(wp).normalize();
      if (up.y < 0.3) up.set(0, 1, 0);
      const waist = wp.clone().addScaledVector(up, 0.2);
      const floor = gy + 0.012, H = Math.max(0.3, waist.y - floor);
      const speed = Math.hypot(d.vx, d.vz);
      const flareT = Math.min(0.4, Math.abs(d.yawRate) * 0.08 + speed * 0.14);
      dress.flare = lerp(dress.flare, flareT, 1 - Math.exp(-dt * 3));
      const caps = [];
      dancers.forEach((dd, di) => {
        const cc = dd.c;
        dd.legs.forEach((lg, li) => {
          const s = li === 0 ? 'L' : 'R';
          const P = [cc.bones[cc.byName['Bip01_' + s + '_Thigh']], cc.bones[cc.byName['Bip01_' + s + '_Calf']], cc.bones[lg.tFoot], cc.bones[lg.tToe]].map((b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld));
          const pad = di === 1 ? 0.035 : 0.02;
          caps.push([P[0], P[1], 0.1 + pad], [P[1], P[2], 0.075 + pad], [P[2], P[3], 0.07 + pad]);
          // below a lifted foot the cloth hangs straight down from it
          const low = P[2].y < P[3].y ? P[2] : P[3];
          caps.push([low, new T.Vector3(low.x, gy, low.z), 0.07 + pad]);
        });
      });
      const HEM = o.hemRadius || 0.47;
      const snap = dt <= 0 || !ring[0].init, easeK = 1 - Math.exp(-dt / 0.08);
      for (let k = 0; k < RINGS; k++) {
        const u = k / (RINGS - 1), r = ring[k], tilt = 1 - sm(0, 0.4, u);
        const lean = H * u * (1 - 0.5 * u) * 0.6;
        const tx = waist.x - up.x * lean, tz = waist.z - up.z * lean, tyaw = d.yaw;
        if (!r.init || dt <= 0) { r.x = tx; r.z = tz; r.yaw = d.yaw; r.init = true; }
        else {
          const a = k === 0 ? 1 : 1 - Math.exp(-dt / (0.015 + 0.3 * Math.pow(u, 1.6)));
          r.x += (tx - r.x) * a; r.z += (tz - r.z) * a;
          const lag = Math.hypot(tx - r.x, tz - r.z), maxLag = 0.05 + 0.3 * u; if (lag > maxLag) { r.x = tx - ((tx - r.x) / lag) * maxLag; r.z = tz - ((tz - r.z) / lag) * maxLag; }
          let dy = tyaw - r.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          r.yaw += dy * a;
        }
        const y = waist.y - H * u + dress.flare * 0.18 * u * u * u;
        const prof = Math.pow(u, 0.9), fl = 1 + dress.flare * u * u;
        const hip = 0.045 * Math.sin(Math.PI * Math.min(1, u / 0.32));
        const rx = (lerp(0.152, HEM, prof) + hip) * fl, rz = (lerp(0.118, HEM, prof) + hip * 1.3) * fl;
        const cy = Math.cos(r.yaw), sy = Math.sin(r.yaw);
        // where each leg crosses this ring's height, relative to the ring centre (caps 0 to 7 are his, 8 to 15 hers)
        const hers = [], his = [];
        for (let q = caps.length - 1; q >= 0; q--) {
          const A = caps[q][0], B = caps[q][1], rad = caps[q][2], aby = B.y - A.y;
          // a leg part that lies nearly level (a lifted thigh) is checked at both ends and the middle, not at one point
          const ts = Math.abs(aby) < 0.14 ? [0, 0.5, 1] : [Math.max(0, Math.min(1, (y - A.y) / aby))];
          for (let n = 0; n < ts.length; n++) {
            const t = ts[n]; if (Math.abs(A.y + aby * t - y) > rad + 0.04) continue;
            const lx = A.x + (B.x - A.x) * t - r.x, lz = A.z + (B.z - A.z) * t - r.z, D = Math.hypot(lx, lz) || 1e-4;
            if (q >= 8) { hers.push([lx, lz, D, rad]); continue; }
            const nx = lx / D, nz = lz / D; let L = Math.max(D - rad - 0.03, lerp(0.13, 0.2, u));
            for (let h = 0; h < hers.length; h++) L = Math.max(L, hers[h][0] * nx + hers[h][1] * nz + hers[h][3] + 0.05);
            his.push([nx, nz, L]);
          }
        }
        for (let j = 0; j < SEG; j++) {
          const a = (j / SEG) * Math.PI * 2;
          const pleat = 1 + (0.06 * Math.sin(a * 9 + k * 0.2) + 0.03 * Math.sin(a * 19 + 1.7 + k * 0.1)) * sm(0.05, 0.5, u);
          const lx = Math.cos(a) * rx * pleat, lz = Math.sin(a) * rz * pleat;
          const ox = lx * cy - lz * sy, oz = lx * sy + lz * cy;
          let x = r.x + ox, z = r.z + oz;
          const yv = y - ((up.x * ox + up.z * oz) / up.y) * tilt;
          // her legs first: the cloth drapes over them like a tent, so a leg stepping out never pokes through
          for (let q = 0; q < hers.length; q++) {
            const lx = hers[q][0], lz = hers[q][1], Dl = hers[q][2], vx = x - r.x, vz = z - r.z, rho = Math.hypot(vx, vz) || 1e-4;
            const cosd = (vx * lx + vz * lz) / (rho * (Dl || 1e-4));
            if (cosd > 0) { const dphi = Math.acos(Math.min(1, cosd)), req = (Dl + hers[q][3]) * Math.exp(-(dphi * dphi) / 0.3); if (req > rho) { x = r.x + (vx * req) / rho; z = r.z + (vz * req) / rho; } }
          }
          // then his: the cloth may not pass the plane just in front of his leg, but never gets pushed into her own legs
          for (let q = 0; q < his.length; q++) {
            const nx = his[q][0], nz = his[q][1], L = his[q][2], proj = (x - r.x) * nx + (z - r.z) * nz, soft = 0.06;
            if (proj > L - soft) { const np = L - soft + soft * (1 - Math.exp(-(proj - (L - soft)) / soft)); x -= nx * (proj - np); z -= nz * (proj - np); }
          }
          // each point of the cloth eases towards where the legs put it, so nothing snaps from one frame to the next
          const i = (k * SEG + j) * 3; let fx = x - r.x, fy = Math.max(floor, yv), fz = z - r.z;
          if (snap) { ease[i] = fx; ease[i + 1] = fy; ease[i + 2] = fz; }
          else { fx = ease[i] += (fx - ease[i]) * easeK; fy = ease[i + 1] += (fy - ease[i + 1]) * easeK; fz = ease[i + 2] += (fz - ease[i + 2]) * easeK; }
          skPos[i] = r.x + fx - group.position.x; skPos[i + 1] = fy - gy; skPos[i + 2] = r.z + fz - group.position.z;
        }
      }
      skGeo.attributes.position.needsUpdate = true;
      skGeo.computeVertexNormals();
      const last = ring[RINGS - 1];
      dress.hemX = last.x; dress.hemZ = last.z; dress.hemR = HEM * (1 + dress.flare); dress.yaw = last.yaw; dress.waistY = waist.y;
    };

    // ---- held hands: where the recording has two hands together, the arms are adjusted so the palms really meet ----
    const handGap = M.hands ? b64(M.hands) : null;
    const PAIRS = [['L', 'R'], ['R', 'L'], ['L', 'L'], ['R', 'R']]; // groom hand, bride hand
    const arms = chars.map((c) => { const a = {}; ['L', 'R'].forEach((s) => { a[s] = { U: c.byName['Bip01_' + s + '_UpperArm'], F: c.byName['Bip01_' + s + '_Forearm'], H: c.byName['Bip01_' + s + '_Hand'], K: c.byName['Bip01_' + s + '_Finger2'] }; }); return a; });
    const iS = new T.Vector3(), iE = new T.Vector3(), iW = new T.Vector3(), iE2 = new T.Vector3(), iW2 = new T.Vector3(), iDir = new T.Vector3(), iPole = new T.Vector3(), iA = new T.Vector3(), iB = new T.Vector3(), iR = new T.Quaternion();
    const palm = (c, arm, out) => out.setFromMatrixPosition(c.bones[arm.H].matrixWorld).add(iA.setFromMatrixPosition(c.bones[arm.K].matrixWorld)).multiplyScalar(0.5);
    // Move one wrist by `delta` with the elbow staying on its side; the hand keeps its own orientation.
    const reach = (d, arm, delta) => {
      const c = d.c;
      iS.setFromMatrixPosition(c.bones[arm.U].matrixWorld); iE.setFromMatrixPosition(c.bones[arm.F].matrixWorld); iW.setFromMatrixPosition(c.bones[arm.H].matrixWorld);
      const a = iE.distanceTo(iS), b = iW.distanceTo(iE);
      iDir.copy(iW).add(delta).sub(iS); const dist = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.004, iDir.length())); iDir.normalize();
      iPole.copy(iE).sub(iS); iPole.addScaledVector(iDir, -iPole.dot(iDir)); if (iPole.lengthSq() < 1e-8) iPole.set(0, -1, 0); iPole.normalize();
      const x = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - x * x));
      iE2.copy(iS).addScaledVector(iDir, x).addScaledVector(iPole, h); iW2.copy(iS).addScaledVector(iDir, dist);
      d.ov = d.ov || {};
      iR.setFromUnitVectors(iA.copy(iE).sub(iS).normalize(), iB.copy(iE2).sub(iS).normalize()); d.ov[arm.U] = iR.clone().multiply(d.worldQ[arm.U]);
      iR.setFromUnitVectors(iA.copy(iW).sub(iE).normalize(), iB.copy(iW2).sub(iE2).normalize()); d.ov[arm.F] = iR.clone().multiply(d.worldQ[arm.F]);
      d.ov[arm.H] = d.worldQ[arm.H].clone();
    };
    const pg = new T.Vector3(), pb = new T.Vector3(), mid = new T.Vector3(), nrm = new T.Vector3(), dg = new T.Vector3(), db = new T.Vector3();
    // ---- posture: a dancer who bows forward from the hips (a salsa lead step) is brought back towards upright ----
    const upper = chars.map((c) => { const top = c.byName.Bip01_Spine1, set = []; c.order.forEach((i) => { let j = i; while (j >= 0 && j !== top) j = c.parents[j]; if (j === top) set.push(i); }); return set; });
    const lp = new T.Vector3(), lh = new T.Vector3(), lAxis = new T.Vector3(), lQ = new T.Quaternion(), UP = new T.Vector3(0, 1, 0);
    const straighten = (d, di) => {
      const c = d.c;
      lp.setFromMatrixPosition(c.bones[c.byName.Bip01_Pelvis].matrixWorld); lh.setFromMatrixPosition(c.bones[c.byName.Bip01_Head].matrixWorld).sub(lp).normalize();
      const lean = Math.acos(Math.max(-1, Math.min(1, lh.y))), over = Math.max(0, lean - 0.1); // free up to about 6 degrees
      const fix = (0.9 * over * over) / (over + 0.05);
      if (fix < 0.002) return false;
      lQ.setFromAxisAngle(lAxis.crossVectors(lh, UP).normalize(), fix);
      d.ov = d.ov || {};
      upper[di].forEach((i) => { d.ov[i] = lQ.clone().multiply(d.worldQ[i]); });
      return true;
    };

    // Which hands hold which at this moment of the recording: [groom side, bride side, strength 0..1].
    let holds = [];
    const findHolds = (u) => {
      holds = []; dancers.forEach((d) => { d.grip = { L: 0, R: 0 }; });
      if (!handGap) return;
      const fpos = Math.max(0, Math.min(NF - 1, u * M.fps)), f0 = Math.floor(fpos), f1 = Math.min(NF - 1, f0 + 1), k = fpos - f0;
      const hold = PAIRS.map((p, i) => 1 - sm(0.13, 0.21, lerp(handGap[f0 * 4 + i], handGap[f1 * 4 + i], k) / 200));
      // a hand near two of the partner's hands shares itself between them, so nothing switches abruptly
      const sumG = { L: 0, R: 0 }, sumB = { L: 0, R: 0 };
      PAIRS.forEach((p, i) => { sumG[p[0]] += hold[i]; sumB[p[1]] += hold[i]; });
      PAIRS.forEach((p, i) => {
        if (hold[i] < 0.004) return;
        const w = (hold[i] * hold[i]) / Math.max(sumG[p[0]], sumB[p[1]]);
        holds.push([p[0], p[1], w]);
        dancers[0].grip[p[0]] = Math.min(1, dancers[0].grip[p[0]] + w); dancers[1].grip[p[1]] = Math.min(1, dancers[1].grip[p[1]] + w);
      });
    };
    const pull = [{ L: new T.Vector3(), R: new T.Vector3() }, { L: new T.Vector3(), R: new T.Vector3() }];
    const joinHands = () => {
      if (!holds.length) return false;
      pull.forEach((q) => { q.L.set(0, 0, 0); q.R.set(0, 0, 0); });
      holds.forEach(([gs, bs, w0]) => {
        let w = w0;
        palm(chars[0], arms[0][gs], pg); palm(chars[1], arms[1][bs], pb);
        mid.copy(pg).add(pb).multiplyScalar(0.5);
        // each palm stays on its owner's side of the meeting point: the side their elbow is on (steady even when the palms overlap)
        nrm.setFromMatrixPosition(chars[0].bones[arms[0][gs].F].matrixWorld).sub(iA.setFromMatrixPosition(chars[1].bones[arms[1][bs].F].matrixWorld)); if (nrm.lengthSq() < 1e-8) nrm.set(1, 0, 0); nrm.normalize();
        w *= 1 - sm(0.32, 0.6, pg.distanceTo(pb)); // hands that have already flown apart are let go
        pull[0][gs].add(dg.copy(mid).addScaledVector(nrm, 0.022).sub(pg).multiplyScalar(w)); pull[1][bs].add(db.copy(mid).addScaledVector(nrm, -0.022).sub(pb).multiplyScalar(w));
      });
      [0, 1].forEach((di) => ['L', 'R'].forEach((sd) => { if (pull[di][sd].lengthSq() > 1e-10) reach(dancers[di], arms[di][sd], pull[di][sd]); }));
      return true;
    };

    let clock = 0, first = true;
    const centroid = new T.Vector3(0, 1, 0), hv = new T.Vector3(), rv = new T.Vector3(), lv = new T.Vector3();
    const pose = (dt) => {
      // loop: false plays the recording once, as it was danced (no blend back to the start); the clock is held inside it
      const u = o.loop ? clock % LOOP : Math.max(0, Math.min(LEN, clock));
      findHolds(u);
      dancers.forEach((d, di) => { d.ov = null; poseAt(d, u); applyPose(d); if (straighten(d, di)) applyPose(d); });
      if (joinHands()) dancers.forEach((d) => { if (d.ov) applyPose(d); });
      dancers.forEach((d) => {
        const c = d.c;
        lv.setFromMatrixPosition(c.bones[c.byName.Bip01_L_Thigh].matrixWorld); rv.setFromMatrixPosition(c.bones[c.byName.Bip01_R_Thigh].matrixWorld);
        const yaw = Math.atan2(rv.z - lv.z, rv.x - lv.x);
        hv.setFromMatrixPosition(c.bones[c.byName.Bip01_Pelvis].matrixWorld);
        if (first || dt <= 0) { d.yaw = yaw; d.yawRate = 0; d.vx = 0; d.vz = 0; }
        else {
          let dy = yaw - d.yaw; if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
          d.yaw = yaw; d.yawRate = lerp(d.yawRate, dy / dt, 0.15);
          d.vx = lerp(d.vx, (hv.x - d.px) / dt, 0.2); d.vz = lerp(d.vz, (hv.z - d.pz) / dt, 0.2);
        }
        d.px = hv.x; d.pz = hv.z;
      });
      const a = dancers[0], b = dancers[1];
      centroid.set((a.px + b.px) / 2, group.position.y + 1.0, (a.pz + b.pz) / 2);
      updateSkirt(first ? 0 : dt);
      first = false;
    };
    const api = {
      group, groom: chars[0], bride: chars[1], skirt, dress, centroid, ready, loopSeconds: LOOP,
      // Advance the dance by dt seconds of real time at the given playback rate (0.5 = half speed).
      step(dt, rate) { clock += dt * (rate == null ? 1 : rate); group.updateMatrixWorld(true); pose(dt); },
      // Jump to a time in the recording (seconds) without motion carry-over.
      seek(sec) { clock = sec; first = true; group.updateMatrixWorld(true); pose(0); },
      bonePos(di, name, out) { const c = chars[di]; return out.setFromMatrixPosition(c.bones[c.byName[name]].matrixWorld); },
    };
    api.seek(0);
    return api;
  }

  window.WeddingFigures = { create };
})();
