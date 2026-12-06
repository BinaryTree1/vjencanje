/* The RSVP: four short steps (coming or not, who and which of them are children, food, then accommodation, transport and a song), sent to /api/rsvp.
   Messages to the couple have their own section below ('Poruka za kasnije'); the form sends note as ''. */
(function () {
  const form = document.querySelector('[data-rsvp]');
  if (!form) return;
  const $ = (sel, root) => (root || form).querySelector(sel);
  const section = form.closest('.rsvp'), thanks = $('[data-thanks]', section), bars = section.querySelectorAll('[data-bar]');
  const errorEl = $('[data-error]'), back = $('[data-back]'), next = $('[data-next]');
  const MEALS = [['sve', 'Jedem sve'], ['vegetarijanski', 'Vegetarijanski'], ['veganski', 'Veganski'], ['bez-glutena', 'Bez glutena']];
  const MAX_GUESTS = 8, SAVED = 'vjencanje-odgovor';
  const kid = () => ({ on: false, age: '', menu: true }); // guest 2 and up may be a child: age, and the children's menu unless they eat as the adults do
  const state = { step: 1, count: 2, names: ['', ''], kids: [kid(), kid()], meals: ['sve', 'sve'], stayPeople: 2, ridePeople: 2, sending: false };

  const coming = () => { const r = form.querySelector('input[name="attending"]:checked'); return r ? r.value === 'da' : null; };
  const steps = () => (coming() === false ? [1, 2, 4] : [1, 2, 3, 4]); // no food question for those who cannot come
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function keepNames() {
    form.querySelectorAll('[data-guest]').forEach((el, i) => {
      state.names[i] = $('[data-name]', el).value;
      const box = $('[data-child]', el);
      if (box) state.kids[i] = { on: box.checked, age: $('[data-age]', el).value.trim(), menu: $('input[type="radio"]:checked', el).value === 'da' };
    });
  }
  function keepMeals() { state.meals = state.meals.map((m, i) => { const r = form.querySelector('input[name="meal-' + i + '"]:checked'); return r ? r.value : m; }); }

  function drawNames() {
    const n = coming() === false ? 1 : state.count;
    // Every child has their own seat at the table; the only choice is what lands on the plate.
    const menu = (i, v, label) => '<label class="chip"><input type="radio" name="menu-' + i + '" value="' + v + '"' + ((state.kids[i].menu ? 'da' : 'ne') === v ? ' checked' : '') + '>' + label + '</label>';
    $('[data-names]').innerHTML = Array.from({ length: n }, (_, i) =>
      '<div class="guest" data-guest><label class="field">' + (i === 0 ? 'Ime i prezime' : 'Ime i prezime, gost ' + (i + 1)) +
      '<input class="in" type="text" data-name maxlength="80" autocomplete="' + (i === 0 ? 'name' : 'off') + '" value="' + esc(state.names[i] || '') + '"></label>' +
      (n > 1 && i > 0 ? '<div class="kid"><label class="chip"><input type="checkbox" data-child' + (state.kids[i].on ? ' checked' : '') + '>Ova osoba je dijete</label>' +
        '<span class="kid-more"' + (state.kids[i].on ? '' : ' hidden') + '><label class="age">Dob<input class="in" type="text" inputmode="numeric" maxlength="2" data-age value="' + esc(state.kids[i].age) + '"></label>' +
        '<span class="seats" role="group" aria-label="Što dijete jede">' + menu(i, 'da', 'Dječji meni') + menu(i, 'ne', 'Jede kao odrasli') + '</span></span></div>' : '') + '</div>').join('');
  }
  function drawMeals() {
    // A child on the children's menu has nothing to choose here; the line says so instead of asking again.
    $('[data-meals]').innerHTML = Array.from({ length: state.count }, (_, i) =>
      '<div class="field" role="group" aria-label="' + esc(state.names[i] || 'Gost ' + (i + 1)) + '">' + esc(state.names[i] || 'Gost ' + (i + 1)) +
      (state.kids[i].on && state.kids[i].menu ? ' <span class="mut">— dječji meni</span>'
        : '<div class="chips">' + MEALS.map(([v, label]) => '<label class="chip"><input type="radio" name="meal-' + i + '" value="' + v + '"' + (state.meals[i] === v ? ' checked' : '') + '>' + label + '</label>').join('') + '</div>') + '</div>').join('');
  }

  function show() {
    const list = steps(), at = list.indexOf(state.step);
    form.querySelectorAll('[data-step]').forEach((fs) => {
      const n = Number(fs.getAttribute('data-step'));
      fs.hidden = n !== state.step;
      const shown = list.indexOf(n);
      $('.n', fs).textContent = String(shown + 1);
      $('[data-stepof]', fs).textContent = 'Korak ' + (shown + 1) + ' od ' + list.length;
    });
    bars.forEach((b, i) => { b.hidden = i >= list.length; if (i <= at) b.setAttribute('data-on', ''); else b.removeAttribute('data-on'); });
    const away = coming() === false;
    $('[data-who-title]').textContent = away ? 'Tko nam javlja?' : 'Tko dolazi?';
    $('[data-count-row]').hidden = away;
    $('[data-stay-box]').hidden = away;
    $('[data-ride-box]').hidden = away;
    $('[data-song]').hidden = away;
    $('[data-contact]').hidden = away;
    $('[data-guests]').textContent = String(state.count);
    $('[data-stay-people]').textContent = String(state.stayPeople);
    $('[data-stay-more]').hidden = !form.elements.stay.checked;
    $('[data-ride-people]').textContent = String(state.ridePeople);
    $('[data-ride-more]').hidden = !form.elements.ride.checked;
    back.hidden = at === 0;
    next.textContent = state.sending ? 'Šaljemo…' : at === list.length - 1 ? 'Pošalji potvrdu' : 'Dalje';
    next.disabled = state.sending;
  }
  function fail(msg, field) {
    errorEl.textContent = msg; errorEl.hidden = !msg;
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    return false;
  }
  function valid() {
    if (state.step === 1 && coming() === null) return fail('Odaberite dolazite li.', form.elements.attending[0]);
    if (state.step === 2) {
      keepNames();
      const inputs = form.querySelectorAll('[data-name]');
      for (let i = 0; i < inputs.length; i++) if (inputs[i].value.trim().length < 2) return fail(i === 0 ? 'Upišite ime i prezime.' : 'Upišite ime i prezime za gosta ' + (i + 1) + '.', inputs[i]);
      const ages = form.querySelectorAll('[data-guest]');
      for (let i = 1; i < ages.length; i++) if (state.kids[i].on && !(/^\d{1,2}$/.test(state.kids[i].age) && Number(state.kids[i].age) <= 17)) return fail('Upišite dob djeteta (gost ' + (i + 1) + '), od 0 do 17.', $('[data-age]', ages[i]));
    }
    if (state.step === 4 && form.elements.ride.checked && coming() && !form.querySelector('input[name="leg"]:checked')) return fail('Odaberite barem jednu vožnju.', form.elements.leg[0]);
    if (state.step === 4 && form.elements.stay.checked && coming() && form.elements.contact.value.trim().length < 5) return fail('Za smještaj upišite email ili telefon', form.elements.contact);
    return fail('') || true;
  }
  function go(step) {
    state.step = step;
    if (step === 2) drawNames();
    if (step === 3) drawMeals();
    show();
    const first = form.querySelector('[data-step="' + step + '"] input, [data-step="' + step + '"] textarea');
    if (first && step !== 1) first.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function answer() {
    const here = coming(), n = here ? state.count : 1;
    return {
      attending: here,
      guests: state.names.slice(0, n).map((name, i) => {
        const child = here && i > 0 && state.kids[i].on ? { age: Number(state.kids[i].age), menu: state.kids[i].menu } : null;
        return { name: name.trim(), meal: here && !(child && child.menu) ? state.meals[i] : null, child };
      }),
      allergies: here ? form.elements.allergies.value.trim() : '',
      accommodation: here && form.elements.stay.checked ? { people: state.stayPeople } : null,
      transport: here && form.elements.ride.checked ? { people: state.ridePeople, legs: Array.from(form.querySelectorAll('input[name="leg"]:checked'), (el) => el.value) } : null,
      contact: here ? form.elements.contact.value.trim() : '',
      song: here ? form.elements.song.value.trim() : '',
      // The message field left the form: 'Poruka za kasnije' below is the one place to write to the couple.
      note: '',
      website: form.elements.website.value,
    };
  }
  function done(a) {
    const first = a.guests[0].name.split(/\s+/)[0];
    $('[data-thanks-title]', section).textContent = 'Hvala, ' + first + '!';
    const wish = [a.accommodation && 'smještajem', a.transport && 'prijevozom'].filter(Boolean).join(' i ');
    const n = a.guests.length, people = n === 1 ? 'jednog gosta' : n < 5 ? n + ' gosta' : n + ' gostiju';
    $('[data-thanks-text]', section).textContent = a.attending
      ? 'Zabilježili smo ' + people + (wish ? ' i želju za ' + wish : '') + '. Vidimo se 24. travnja.'
      : 'Žao nam je što nećete moći doći. Hvala što ste javili.';
    form.hidden = true; section.querySelector('.intro').hidden = true; thanks.hidden = false; thanks.focus({ preventScroll: true });
  }
  async function send() {
    const a = answer();
    state.sending = true; show();
    try {
      const res = await fetch('/api/rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Slanje nije uspjelo.');
      try { localStorage.setItem(SAVED, JSON.stringify(a)); } catch (e) { /* private mode: the answer is saved on the server anyway */ }
      done(a);
    } catch (e) {
      fail((e && e.message && !/fetch|network|load/i.test(e.message) ? e.message : 'Slanje nije uspjelo.') + ' Vaš odgovor je još ovdje: pokušajte ponovno ili nam se javite.');
    } finally { state.sending = false; show(); }
  }

  next.addEventListener('click', () => {
    if (state.sending || !valid()) return;
    if (state.step === 3) keepMeals();
    const list = steps(), at = list.indexOf(state.step);
    if (at === list.length - 1) send(); else go(list[at + 1]);
  });
  back.addEventListener('click', () => {
    if (state.step === 2) keepNames();
    if (state.step === 3) keepMeals();
    fail('');
    const list = steps(), at = list.indexOf(state.step);
    if (at > 0) go(list[at - 1]);
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') { e.preventDefault(); next.click(); } });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'attending' || e.target.name === 'stay' || e.target.name === 'ride') { fail(''); show(); }
    if (e.target.matches('[data-child]')) { const more = e.target.closest('.kid').querySelector('.kid-more'); more.hidden = !e.target.checked; if (e.target.checked) $('[data-age]', more).focus(); }
  });
  const resize = (by) => {
    keepNames();
    state.count = Math.max(1, Math.min(MAX_GUESTS, state.count + by));
    while (state.names.length < state.count) { state.names.push(''); state.kids.push(kid()); state.meals.push('sve'); }
    state.stayPeople = Math.min(state.stayPeople, state.count) || 1;
    if (by > 0 && state.stayPeople === state.count - 1) state.stayPeople = state.count; // by default accommodation and transport are for everyone
    state.ridePeople = Math.min(state.ridePeople, state.count) || 1;
    if (by > 0 && state.ridePeople === state.count - 1) state.ridePeople = state.count;
    drawNames(); show();
  };
  $('[data-less]').addEventListener('click', () => resize(-1));
  $('[data-more]').addEventListener('click', () => resize(1));
  $('[data-stay-less]').addEventListener('click', () => { state.stayPeople = Math.max(1, state.stayPeople - 1); show(); });
  $('[data-stay-more-btn]').addEventListener('click', () => { state.stayPeople = Math.min(state.count, state.stayPeople + 1); show(); });
  $('[data-ride-less]').addEventListener('click', () => { state.ridePeople = Math.max(1, state.ridePeople - 1); show(); });
  $('[data-ride-more-btn]').addEventListener('click', () => { state.ridePeople = Math.min(state.count, state.ridePeople + 1); show(); });
  $('[data-again]', section).addEventListener('click', () => {
    try { localStorage.removeItem(SAVED); } catch (e) { /* nothing stored */ }
    thanks.hidden = true; form.hidden = false; section.querySelector('.intro').hidden = false; go(1);
  });

  // A guest who has already answered on this device sees the thank-you again, with the option to change the answer.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVED) || 'null'); } catch (e) { saved = null; }
  show();
  if (saved && saved.guests && saved.guests[0]) done(saved);
})();
