/* Brush-stroke fills for the components: buttons, chosen chips, progress bars, step numbers, timeline dabs.
   Each is a small picture made here once, out of overlapping strokes like the ones in the painting, and handed to the
   stylesheet as a custom property (--paint-ink, --paint-green, --paint-bar, --paint-bar-off, --dab-ink, --dab-green).
   The class "painted" on <html> tells site.css they are there. */
(function () {
  let seed = 2027; const R = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (seed / 4294967296) * (b - a); };
  const hsl = (h, s, l, a) => 'hsla(' + h.toFixed(0) + ',' + s.toFixed(0) + '%,' + l.toFixed(0) + '%,' + a + ')';

  // One stroke: a rounded body, then a few bristle lines along it, lighter above and darker below, like thick paint.
  function stroke(g, x, y, len, wid, ang, c) {
    const l = c[2] + R(-5, 5), h = c[0] + R(-4, 4), s = c[1] + R(-5, 5);
    g.save(); g.translate(x, y); g.rotate(ang); g.lineCap = 'round';
    g.strokeStyle = hsl(h, s, l, 1); g.lineWidth = wid; g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
    for (let i = -1; i <= 1; i++) { g.strokeStyle = i < 0 ? hsl(h, s, l + 9, 0.5) : i > 0 ? hsl(h, s, l - 8, 0.45) : hsl(h, s, l + 4, 0.3); g.lineWidth = 1; g.beginPath(); g.moveTo(-len / 2 + R(0, 3), i * wid * 0.26); g.lineTo(len / 2 - R(0, 4), i * wid * 0.26 + R(-0.5, 0.5)); g.stroke(); }
    g.restore();
  }
  // A band of strokes filling w x h, with ragged ends. c = [hue, saturation, lightness].
  function band(w, h, c, len, wid) {
    const k = 2, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k; const g = cv.getContext('2d'); g.scale(k, k);
    const rows = Math.max(1, Math.round((h - wid * 0.5) / (wid * 0.6)));
    for (let pass = 0; pass < 2; pass++) for (let r = 0; r < rows; r++) {
      const y = rows === 1 ? h / 2 : wid * 0.55 + (r / (rows - 1)) * (h - wid * 1.1);
      for (let x = wid * 0.5 + R(-len * 0.3, 0); x < w - wid * 0.4; ) { const L = len * R(0.7, 1.2), cx = Math.min(w - wid * 0.6 - L / 2, Math.max(wid * 0.6 + L / 2, x + L / 2)); stroke(g, cx + R(-2, 2), y + R(-1.2, 1.2), L, wid * R(0.85, 1.1), R(-0.09, 0.07), c); x += L * R(0.55, 0.8); }
    }
    return 'url(' + cv.toDataURL('image/png') + ')';
  }
  // A round dab: a few short strokes fanned inside a circle of diameter d.
  function dab(d, c) {
    const k = 2, cv = document.createElement('canvas'); cv.width = cv.height = d * k; const g = cv.getContext('2d'); g.scale(k, k);
    const wid = d * 0.3;
    for (let i = 0; i < 9; i++) { const y = d * (0.24 + 0.52 * (i % 5) / 4), half = Math.sqrt(Math.max(0.02, 0.25 - Math.pow(y / d - 0.5, 2))) * d; stroke(g, d / 2 + R(-1, 1), y + R(-1, 1), Math.max(2, half * 2 - wid * 0.9) * R(0.8, 1), wid * R(0.85, 1.05), R(-0.25, 0.2), c); }
    return 'url(' + cv.toDataURL('image/png') + ')';
  }
  try {
    const INK = [216, 37, 21], GREEN = [102, 34, 28], PALE = [96, 22, 78], st = document.documentElement.style;
    st.setProperty('--paint-ink', band(300, 54, INK, 30, 10));
    st.setProperty('--paint-green', band(150, 42, GREEN, 26, 9));
    st.setProperty('--paint-bar', band(48, 8, GREEN, 20, 5.5));
    st.setProperty('--paint-bar-off', band(48, 8, PALE, 20, 5.5));
    st.setProperty('--dab-ink', dab(34, INK));
    st.setProperty('--dab-green', dab(26, GREEN));
    document.documentElement.classList.add('painted');
  } catch (e) { /* no canvas: the flat colours in the stylesheet stay */ }
})();
