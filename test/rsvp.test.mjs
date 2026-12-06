import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { composeMail } from '../lib/mail.mjs';

// One trip through the real server: an answer goes in, a bad one is refused, the email copy goes out, and the couple's
// list shows the totals. (The MySQL copy needs a running database: see the README for how it was checked.)
test('an answer is stored and emailed, a bad one is refused, and the private list adds it up', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vjencanje-')), dataFile = path.join(dir, 'odgovori.jsonl');
  const mailed = [];
  const server = createServer({ dataFile, adminKey: 'tajna', mail: async (a, when) => { mailed.push(composeMail(a, when)); } });
  await new Promise((r) => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (body) => fetch(base + '/api/rsvp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const good = { attending: true, guests: [{ name: 'Ana Horvat', meal: 'sve' }, { name: 'Marko Horvat', meal: 'vegetarijanski' }, { name: 'Luka Horvat', meal: null, child: { age: 4, menu: true } }], allergies: 'orasi', accommodation: { people: 2 }, transport: { people: 3, legs: ['u-grad'] }, contact: '091 123 4567', song: '', note: '<b>Sretno</b>', website: '' };
    assert.equal((await post(good)).status, 200);
    assert.equal((await post({ attending: true, guests: [{ name: 'A', meal: 'sve' }] })).status, 400, 'a one-letter name is refused');
    assert.equal((await post({ ...good, accommodation: { people: 5 } })).status, 400, 'more beds than guests is refused');
    assert.equal((await post({ ...good, transport: { people: 3, legs: [] } })).status, 400, 'transport without a ride is refused');
    assert.equal((await post({ ...good, contact: '' })).status, 400, 'accommodation without a phone or email is refused');
    assert.equal((await post({ ...good, guests: [good.guests[0], { name: 'Luka Horvat', meal: 'sve', child: { age: 30, menu: true } }] })).status, 400, 'a child of 30 is refused');
    assert.equal((await post({ ...good, guests: [good.guests[0], { name: 'Iva Horvat', meal: null, child: { age: 9, menu: false } }] })).status, 400, 'a child eating the regular menu still needs a meal chosen');
    assert.equal((await post({ ...good, guests: [{ name: 'Robot', meal: 'sve' }], website: 'http://spam' })).status, 200, 'a form-filler gets a quiet yes');

    const saved = fs.readFileSync(dataFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(saved.length, 1, 'only the real answer is kept');
    assert.deepEqual(saved[0].guests.map((g) => [g.name, g.child]), [['Ana Horvat', null], ['Marko Horvat', null], ['Luka Horvat', { age: 4, menu: true }]]);
    assert.deepEqual(saved[0].accommodation, { people: 2 });
    assert.equal(mailed.length, 1, 'one email per real answer');
    assert.equal(mailed[0].subject, 'Potvrda dolaska: Ana Horvat (3), dolazi');
    assert.match(mailed[0].text, /3\. Luka Horvat, dijete 4 g\., dječji meni/);
    assert.match(mailed[0].text, /2\. Marko Horvat \(vegetarijanski\)/);
    assert.match(mailed[0].text, /Smještaj: za 2 os\., subota na nedjelju/);
    assert.match(mailed[0].text, /Prijevoz: za 3 os\., natrag u grad/);
    assert.match(mailed[0].text, /Kontakt: 091 123 4567/);
    assert.ok(!mailed[0].text.includes('Sretno'), 'the note is not in the email: it waits for after the wedding');

    assert.equal((await fetch(base + '/odgovori')).status, 404, 'the list is hidden without the key');
    const page = await (await fetch(base + '/odgovori?kljuc=tajna')).text();
    assert.match(page, /Gostiju dolazi: <b>3<\/b>/);
    assert.match(page, /Djece: <b>1<\/b><\/li><li>Dječji meni: <b>1<\/b>/);
    assert.match(page, /Jede sve: <b>1<\/b>/, 'a child on the children’s menu does not count toward the adult meals');
    assert.match(page, /Smještaj, osoba: <b>2<\/b><\/li><li>Prijevoz do Corberonea: <b>0<\/b><\/li><li>Prijevoz u grad: <b>3<\/b>/);
    assert.ok(!page.includes('Sretno'), 'the note is not in the list either: it waits for after the wedding');
    assert.match(page, /Poruka uz odgovor: <b>1<\/b>/);
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/../server.mjs')).status, 404, 'files outside public/ are not served');
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
