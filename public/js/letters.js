/* Brushed lettering for names and large headings (elements marked data-brush).
   Each is redrawn on a canvas: first the letters in flat ink, which keeps their form, then small soft dabs of nearly
   the same ink laid over them. The dabs mottle the ink like paint and let the edges swell a hair past the outline.
   The real text stays in the page for screen readers, search and copying; if anything here fails it simply stays visible. */
(function () {
  const K = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), FACE = '"Cormorant Garamond", Georgia, serif', WEIGHT = 600;
  const els = Array.prototype.slice.call(document.querySelectorAll('[data-brush]'));
  if (!els.length || !document.createElement('canvas').getContext) return;

  function paint(el) {
    // the room the words have: the inside of the element's parent, as for ordinary text
    const cs = getComputedStyle(el), ps = getComputedStyle(el.parentElement), box = el.parentElement.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight);
    if (!(box > 0) || !el.offsetParent) return; // not on screen (hidden): painted later if it appears
    let label = el.querySelector('.brush-text'), cv = el.querySelector('canvas.brush-ink');
    if (!label) { // first time: keep the words as real text, move them out of sight once the canvas is there
      label = document.createElement('span'); label.className = 'brush-text';
      while (el.firstChild) label.appendChild(el.firstChild);
      cv = document.createElement('canvas'); cv.className = 'brush-ink'; cv.setAttribute('aria-hidden', 'true');
      el.appendChild(label); el.appendChild(cv);
    }
    el.classList.remove('brushed'); // measure with the text in its normal place
    const text = label.textContent.replace(/\s+/g, ' ').trim(), size = parseFloat(cs.fontSize) * K, italic = cs.fontStyle === 'italic';
    const font = (italic ? 'italic ' : '') + WEIGHT + ' ' + size + 'px ' + FACE;
    const rgb = (cs.color.match(/[\d.]+/g) || [0, 0, 0]).map(Number), light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 150;
    const INK = light ? [44, 58, 90] : [216, 38, 22];
    const m = document.createElement('canvas').getContext('2d'); m.font = font;
    // break into lines the way the box would
    const pad = Math.ceil(size * 0.18), words = text.split(' '), lines = [], room = box * K;
    let line = '';
    words.forEach((w) => { const next = line ? line + ' ' + w : w; if (line && m.measureText(next).width > room) { lines.push(line); line = w; } else line = next; });
    if (line) lines.push(line);
    const lhCss = parseFloat(cs.lineHeight), lh = (lhCss > 0 ? lhCss * K : size * 1.08), centred = cs.textAlign === 'center';
    const W = Math.ceil(Math.max.apply(null, lines.map((t) => m.measureText(t).width)) + pad * 2), H = Math.ceil(lh * (lines.length - 1) + size * 1.34);
    m.canvas.width = W; m.canvas.height = H; m.font = font; m.fillStyle = '#000';
    const xOf = (t) => (centred ? (W - m.measureText(t).width) / 2 : pad);
    lines.forEach((t, i) => m.fillText(t, xOf(t), size * 0.98 + i * lh));

    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    let seed = 7; for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0; // the same word is always painted the same way
    const R = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (seed / 4294967296) * (b - a); };
    const hsl = (h, s, l, a) => 'hsla(' + h + ',' + s + '%,' + l + '%,' + a + ')';
    // 1. the letters themselves, in flat ink: this is what keeps their form
    g.font = font; g.fillStyle = hsl(INK[0], INK[1], INK[2], 1);
    lines.forEach((t, i) => g.fillText(t, xOf(t), size * 0.98 + i * lh));
    // 2. soft dabs laid over them, each one centred inside a letter: short, round-ended, turned this way and that,
    //    a shade lighter or darker and a touch bluer or greener. Inside they give the ink the mottled look of paint;
    //    at the sides their round ends reach the outline and here and there a hair past it, so the edge is soft, not cut.
    const stencil = m.getImageData(0, 0, W, H).data, step = Math.max(1.5, size * 0.03), len = size * 0.042, wid = size * 0.028, e = Math.max(1, Math.round(size * 0.028));
    const ink = (x, y) => x >= 0 && y >= 0 && x < W && y < H && stencil[(y * W + x) * 4 + 3] > 150;
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const px = Math.round(x + R(-0.5, 0.5) * step), py = Math.round(y + R(-0.5, 0.5) * step);
      if (!ink(px, py) || !ink(px - e, py) || !ink(px + e, py) || !ink(px, py - e) || !ink(px, py + e)) continue; // a little way in from the edge
      const a = -0.55 + R(-0.7, 0.7), L = len * R(0.6, 1.25), dx = Math.cos(a) * L / 2, dy = Math.sin(a) * L / 2;
      g.strokeStyle = hsl(INK[0] + R(-12, 10), INK[1] + R(-6, 6), INK[2] + R(-5, 8) * (light ? 0.5 : 1), 0.8);
      g.lineWidth = wid * R(0.75, 1.15);
      g.beginPath(); g.moveTo(px - dx, py - dy); g.lineTo(px + dx, py + dy); g.stroke();
    }

    // sit exactly where the text sat: the spare room around the letters hangs outside the box
    cv.style.width = (W / K) + 'px';
    cv.style.margin = (-size * 0.13 / K) + 'px ' + (centred ? (box - W / K) / 2 : -pad / K) + 'px ' + (-size * 0.2 / K) + 'px';
    el.classList.add('brushed');
  }

  const all = () => els.forEach((el) => { try { paint(el); } catch (e) { el.classList.remove('brushed'); } });
  const fonts = document.fonts;
  const start = () => { all(); setTimeout(all, 1200); };
  if (fonts && fonts.load) Promise.all([fonts.load('italic ' + WEIGHT + ' 64px ' + FACE), fonts.load(WEIGHT + ' 36px ' + FACE)]).then(start, start); else start();
  let timer = 0, lastW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth === lastW) return; lastW = window.innerWidth; clearTimeout(timer); timer = setTimeout(all, 180); });
  // things that appear later (the thank-you card, the plain header) are painted when they show
  window.WeddingLetters = { repaint: all };
})();
