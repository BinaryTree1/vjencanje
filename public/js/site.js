/* Page start-up: the painted story, the small paintings, the countdown and the calendar file. */
(function () {
  const WEDDING_DAY = new Date(2027, 3, 24, 16, 0); // the ceremony: 24 April 2027 at 16:00, local time

  // The painted story is the heavy part of the page, so it is fetched only after the text is on screen, and not at all
  // where it cannot run (no WebGL) or where the visitor has asked the browser to save data. Then the invitation is
  // shown as plain text instead.
  const story = document.querySelector('[data-story]'), html = document.documentElement;
  const plain = () => html.classList.add('no-story');
  const canPaint = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } };
  const fetchScript = (src) => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = ok; s.onerror = () => fail(new Error(src)); document.head.appendChild(s); });
  if (!story || !canPaint() || (navigator.connection && navigator.connection.saveData)) plain();
  else Promise.all(['js/three.min.js', 'js/paint.js', 'js/models.js', 'js/motion.js', 'js/figures.js', 'js/story.js'].map(fetchScript))
    .then(() => { if (window.WeddingStory.start(story)) html.classList.add('story-on'); else plain(); })
    .catch(() => plain());

  if (window.WeddingDeco) window.WeddingDeco.paint(document.body);

  // Life in the components: cards rise into place when reached, the schedule draws itself, the seconds tick.
  html.classList.add('js');
  const risen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.setAttribute('data-in', ''); risen.unobserve(e.target); } }), { threshold: 0.15 });
  document.querySelectorAll('[data-rise]').forEach((el) => risen.observe(el));

  // Countdown: whole days in the story caption, days / hours / minutes / seconds in the tiles.
  const dayEls = document.querySelectorAll('[data-days]'), tiles = {};
  document.querySelectorAll('[data-count]').forEach((el) => { tiles[el.getAttribute('data-count')] = el; });
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const left = Math.max(0, WEDDING_DAY - new Date()), s = Math.floor(left / 1000);
    dayEls.forEach((el) => { el.textContent = String(Math.ceil(left / 86400000)); });
    const set = (el, v) => { if (el.textContent === v) return; el.textContent = v; el.removeAttribute('data-tick'); void el.offsetWidth; el.setAttribute('data-tick', ''); }; // a changed number drops in
    if (tiles.d) { set(tiles.d, String(Math.floor(s / 86400))); set(tiles.h, pad(Math.floor(s / 3600) % 24)); set(tiles.m, pad(Math.floor(s / 60) % 60)); set(tiles.s, pad(s % 60)); }
  };
  tick();
  setInterval(tick, 1000);

  // "Add to calendar", in floating local time: the church ceremony (16:00 to 17:00) and the party at Corberon (18:00 till
  // dawn). A button names its event in data-calendar; one without a name (on the RSVP thank-you card) adds both.
  const EVENTS = {
    crkva: ['UID:vjencanje-filip-maja-2027', 'DTSTART:20270424T160000', 'DTEND:20270424T170000', 'SUMMARY:Vjenčanje Maje i Filipa',
      'LOCATION:Crkva sv. Blaža\\, Prilaz Gjure Deželića 64\\, Zagreb', 'DESCRIPTION:Nakon vjenčanja slavlje u Wedding Resortu Corberon.'],
    corberon: ['UID:slavlje-filip-maja-2027', 'DTSTART:20270424T180000', 'DTEND:20270425T060000', 'SUMMARY:Slavlje Maje i Filipa',
      'LOCATION:Wedding Resort Corberon\\, Mačkovec\\, Brdovec', 'DESCRIPTION:S našim gostima plešemo do zore.'],
  };
  const ics = (keys) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Maja i Filip//Vjencanje//HR',
    ...keys.flatMap((k) => ['BEGIN:VEVENT', 'DTSTAMP:20270101T000000Z', ...EVENTS[k], 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
  document.querySelectorAll('[data-calendar]').forEach((btn) => btn.addEventListener('click', () => {
    const which = btn.getAttribute('data-calendar'), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics(which ? [which] : Object.keys(EVENTS))], { type: 'text/calendar' }));
    a.download = 'vjencanje-' + (which || 'filip-maja') + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }));
})();
