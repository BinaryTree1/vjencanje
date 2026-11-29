/* WeddingDeco: small Monet-style paintings for the static parts of the page, drawn in dabs on <canvas data-deco="...">.
   Kinds: "lilies" (a cluster of water lilies), "pond" (a strip of pond with lilies), "willow" (a fringe of willow from the top).
   data-fade on a pond: "top" (default), "bottom", "both" or "none" says which edges melt into the page.
     WeddingDeco.paint(root) paints every such canvas inside root. */
(function () {
  function paint(root) {
    let seed = 1883; const R = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (seed / 4294967296) * (b - a); };
    const hsl = (h, s, l) => 'hsl(' + h.toFixed(0) + ',' + s.toFixed(0) + '%,' + l.toFixed(0) + '%)';
    const dab = (g, x, y, w, h, rot, col, a) => { g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.2832); g.fill(); g.restore(); };
    const water = (g, x, y, k) => dab(g, x, y, R(30, 60) * k, R(8, 14) * k, R(-0.1, 0.1), R(0, 1) < 0.16 ? hsl(R(285, 335), 38, R(78, 86)) : hsl(R(175, 222), R(26, 44), R(62, 84)), 0.85);
    const lily = (g, x, y, k) => {
      const w = R(34, 58) * k;
      dab(g, x, y, w, w * 0.4, R(-0.08, 0.08), hsl(R(96, 140), R(28, 44), R(36, 48)), 0.95);
      dab(g, x - w * 0.12, y - w * 0.05, w * 0.6, w * 0.2, R(-0.1, 0.1), hsl(R(84, 120), R(34, 50), R(52, 62)), 0.9);
      if (R(0, 1) < 0.5) {
        const pink = R(0, 1) < 0.65, n = 5;
        dab(g, x, y - w * 0.1, w * 0.26, w * 0.17, 0, pink ? hsl(R(336, 348), 66, 80) : hsl(42, 55, 93), 1);
        for (let i = 0; i < n; i++) { const a = -Math.PI * (i / (n - 1)); dab(g, x + Math.cos(a) * w * 0.13, y - w * 0.1 + Math.sin(a) * w * 0.12, w * 0.24, w * 0.12, a + 1.57, pink ? hsl(R(332, 350), R(62, 80), R(76, 88)) : hsl(R(36, 50), 60, R(92, 97)), 0.96); }
        dab(g, x, y - w * 0.09, w * 0.07, w * 0.05, 0, hsl(46, 90, 62), 1);
      }
    };
    const fade = (g, W, H, grad) => { g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1; g.fillStyle = grad; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; };
    Array.prototype.forEach.call(root.querySelectorAll('canvas[data-deco]'), (c) => {
      const g = c.getContext('2d'), W = c.width, H = c.height, kind = c.getAttribute('data-deco'), edge = c.getAttribute('data-fade') || 'top';
      g.clearRect(0, 0, W, H);
      if (kind === 'pond') {
        const n = Math.round((W * H) / 250);
        for (let i = 0; i < n; i++) { const y = R(0, H); water(g, R(-20, W + 20), y, 1.1 + y / H); }
        const rows = Math.max(2, Math.round(H / 55)); for (let r = 0; r < rows; r++) { const y = H * (0.3 + 0.62 * (r / (rows - 1))), k = 0.9 + 1.5 * (r / (rows - 1)), m = Math.round(R(5, 9)); let x = R(-30, 60); for (let i = 0; i < m; i++) { lily(g, x, y + R(-10, 10) * k, k); x += R(40, 120) * k; } }
        if (edge !== 'none') { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, edge === 'bottom' ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0)'); gr.addColorStop(0.45, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,1)'); gr.addColorStop(1, edge === 'top' ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0)'); fade(g, W, H, gr); }
      } else if (kind === 'lilies') {
        for (let i = 0; i < 90; i++) water(g, W / 2 + R(-0.42, 0.42) * W, H * 0.58 + R(-0.3, 0.3) * H, 1.2);
        [[-0.2, 0.06, 1.5], [0.2, 0.0, 1.7], [0, 0.16, 2.1], [-0.07, -0.1, 1.3], [0.1, -0.14, 1.2]].forEach((p) => lily(g, W / 2 + p[0] * W, H * 0.58 + p[1] * H, p[2] * (H / 180)));
        const gr = g.createRadialGradient(W / 2, H * 0.56, H * 0.12, W / 2, H * 0.56, W * 0.5); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); fade(g, W, H, gr);
      } else {
        for (let i = 0; i < 64; i++) {
          const x0 = R(-10, W + 10), len = R(0.3, 1) * H * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7))), bend = R(-26, 26), hue = R(72, 112);
          for (let y = 0; y < len; y += 13) { const k = y / len, x = x0 + bend * k * k; dab(g, x + R(-5, 5), y, R(20, 30), R(6, 9), (R(0, 1) < 0.5 ? 1 : -1) * R(0.9, 1.3), hsl(hue + R(-10, 10), R(32, 50), R(44, 64)), 0.9 * (1 - 0.6 * k)); }
        }
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); fade(g, W, H, gr);
      }
    });
  }
  window.WeddingDeco = { paint };
})();
