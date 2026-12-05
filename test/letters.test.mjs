import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { openLetterFile, sendWeeklyLetter, LETTERS_FROM } from '../lib/letters.mjs';
import { composeLetter } from '../lib/mail.mjs';

// Two letters go in through the real server; then the weekly post: nothing before the start, one at the start,
// nothing a day later, the other a week later, and nothing once all are sent.
test('letters are kept unsent, then emailed one a week from the Monday after the wedding', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vjencanje-')), lettersFile = path.join(dir, 'poruke.jsonl');
  const server = createServer({ dataFile: path.join(dir, 'odgovori.jsonl'), lettersFile });
  await new Promise((r) => server.listen(0, r));
  const post = (body) => fetch('http://127.0.0.1:' + server.address().port + '/api/poruka', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post({ author: 'Ana', body: 'Sretno vam bilo!' })).status, 200);
    assert.equal((await post({ author: 'Marko', body: 'Pazite jedno na drugo.' })).status, 200);
    assert.equal((await post({ author: 'Ivo', body: '' })).status, 400, 'an empty letter is refused');
  } finally { server.close(); }

  const store = openLetterFile(lettersFile), sent = [], day = 24 * 3600 * 1000;
  const tick = (offset) => sendWeeklyLetter({ store, send: async (l) => { sent.push(l.author); }, now: new Date(LETTERS_FROM.getTime() + offset), random: () => 0 });
  assert.equal(await tick(-day), null, 'nothing before the start');
  assert.equal((await tick(0)).author, 'Ana');
  assert.equal(await tick(day), null, 'only one a week');
  assert.equal((await tick(7 * day)).author, 'Marko');
  assert.equal(await tick(14 * day), null, 'nothing left to send');
  assert.deepEqual(sent, ['Ana', 'Marko']);
  assert.deepEqual(await store.counts(), { waiting: 0, sent: 2 });
  assert.equal(composeLetter({ author: 'Ana', body: 'Sretno vam bilo!', at: '2027-03-01T10:00:00Z' }).subject, 'Poruka tjedna od Ana');
  fs.rmSync(dir, { recursive: true, force: true });
});
