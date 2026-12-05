/* Letters for later: a guest writes the couple a message, sent to /api/poruka. The server keeps it unread until its week. */
(function () {
  const form = document.querySelector('[data-letter]');
  if (!form) return;
  const section = form.closest('.letter'), thanks = section.querySelector('[data-letter-thanks]');
  const errorEl = form.querySelector('[data-letter-error]'), button = form.querySelector('[data-letter-send]');
  const fail = (msg, field) => { errorEl.textContent = msg; errorEl.hidden = !msg; if (field) field.focus(); };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const author = form.elements.author.value.trim(), body = form.elements.body.value.trim();
    if (author.length < 2) return fail('Upišite svoje ime.', form.elements.author);
    if (body.length < 3) return fail('Napišite poruku.', form.elements.body);
    fail(''); button.disabled = true; button.textContent = 'Šaljemo…';
    try {
      const res = await fetch('/api/poruka', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ author, body, website: form.elements.website.value }) });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(answer.error || 'Slanje nije uspjelo.');
      form.elements.body.value = '';
      form.hidden = true; thanks.hidden = false; thanks.focus({ preventScroll: true });
    } catch (err) {
      fail((err && err.message && !/fetch|network|load/i.test(err.message) ? err.message : 'Slanje nije uspjelo.') + ' Poruka je još ovdje: pokušajte ponovno.');
    } finally { button.disabled = false; button.textContent = 'Pošalji poruku'; }
  });
  section.querySelector('[data-letter-again]').addEventListener('click', () => { thanks.hidden = true; form.hidden = false; form.elements.body.focus(); });
})();
