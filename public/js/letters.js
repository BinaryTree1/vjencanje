/* Brushed lettering for names and large headings (elements marked data-brush).
   Each is redrawn on a canvas: the box is covered with the same dabs the pictures are made of (a rounded stroke with a
   few bristle lines, lighter above and darker below) in one ink that varies only a little from dab to dab, and then
   everything outside the letter shapes is taken away, so the letters keep their form; a few strokes are then allowed to
   run a hair past the edges, as a brush does.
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
    m.canvas.width = W; m.canvas.height = H; m.font = font; m.fillStyle = m.strokeStyle = '#000'; m.lineJoin = 'round'; m.lineWidth = size * 0.016;
    const xOf = (t) => (centred ? (W - m.measureText(t).width) / 2 : pad);
    lines.forEach((t, i) => { m.fillText(t, xOf(t), size * 0.98 + i * lh); m.strokeText(t, xOf(t), size * 0.98 + i * lh); });

    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    let seed = 7; for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0; // the same word is always painted the same way
    const R = (a, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (seed / 4294967296) * (b - a); };
    const hsl = (h, s, l, a) => 'hsla(' + h + ',' + s + '%,' + l + '%,' + a + ')';
    const wid = size * 0.1, len = size * 0.3, rows = Math.ceil(H / (wid * 0.6)) + 1;
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) for (let r = 0; r < rows; r++) for (let x = R(-len, 0); x < W + len * 0.4; ) {
      const L = len * R(0.65, 1.2), y = r * wid * 0.6 + R(-wid * 0.25, wid * 0.25), ang = R(-0.2, 0.14), w2 = wid * R(0.85, 1.1);
      const h = INK[0] + R(-4, 4), s = INK[1] + R(-5, 5), l = INK[2] + R(-8, 10) * (light ? 0.6 : 1);
      g.save(); g.translate(x + L / 2, y); g.rotate(ang);
      g.strokeStyle = hsl(h, s, l, 1); g.lineWidth = w2; g.beginPath(); g.moveTo(-L / 2, 0); g.lineTo(L / 2, 0); g.stroke();
      for (let i = -1; i <= 1; i++) { g.strokeStyle = i < 0 ? hsl(h, s, l + (light ? 6 : 13), 0.6) : i > 0 ? hsl(h, s, l - (light ? 14 : 9), 0.55) : hsl(h, s, l + 5, 0.3); g.lineWidth = Math.max(1, size * 0.011); g.beginPath(); g.moveTo(-L / 2 + R(0, 4), i * w2 * 0.27); g.lineTo(L / 2 - R(0, 5), i * w2 * 0.27 + R(-0.6, 0.6)); g.stroke(); }
      g.restore();
      x += L * R(0.5, 0.75);
    }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(m.canvas, 0, 0); g.globalCompositeOperation = 'source-over';
    // A brush does not stop exactly at the line: where a row of dabs meets the side of a letter, some of them run a
    // hair past it. Short strokes are added there, starting inside the letter and ending just outside.
    const stencil = m.getImageData(0, 0, W, H).data, inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H && stencil[(y * W + x) * 4 + 3] > 128;
    const over = size * 0.024, row = Math.max(2, Math.round(size * 0.03));   // bristle-thin, and only a hair long
    for (let y = Math.round(row / 2); y < H; y += row) for (let x = 1; x < W; x++) {
      const now = inside(x, y), before = inside(x - 1, y);
      if (now === before || R(0, 1) > 0.38) continue;
      const out = (now ? -1 : 1) * R(0.3, 1) * over, into = (now ? 1 : -1) * R(0.03, 0.07) * size, yy = y + R(-row * 0.3, row * 0.3);
      const h = INK[0] + R(-4, 4), sat = INK[1] + R(-5, 5), l = INK[2] + R(-8, 10) * (light ? 0.6 : 1);
      g.strokeStyle = hsl(h, sat, l, 0.9); g.lineWidth = size * 0.02 * R(0.7, 1.3);
      g.beginPath(); g.moveTo(x + out, yy + R(-0.6, 0.6)); g.lineTo(x + into, yy); g.stroke();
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
