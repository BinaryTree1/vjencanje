// The whole site in one small server: the pages from public/, the RSVP inbox, letters for later (one emailed each week
// after the wedding), and a private list of answers.
// Every answer is kept in up to three places: MySQL (the one to query), an email to the couple, and a local file.
//   PORT        port to listen on (default 4173)
//   MYSQL_URL   mysql://user:password@host:3306/database; without it answers go to the file and email only
//   SMTP_URL    smtps://user:password@host for sending the email copy, with MAIL_TO (and optionally MAIL_FROM)
//   DATA_FILE   the local file copy (default data/odgovori.jsonl)
//   LETTERS_FILE  the letters, when there is no MySQL, and a copy when there is (default data/poruke.jsonl)
//   ADMIN_KEY   password for /odgovori; without it the list of answers is switched off
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkAnswer, openFile, summarize, MEALS, LEGS } from './lib/rsvp.mjs';
import { checkLetter, openLetterFile, sendWeeklyLetter } from './lib/letters.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon' };
const MEAL_NAMES = { sve: 'sve', vegetarijanski: 'vegetarijanski', veganski: 'veganski', 'bez-glutena': 'bez glutena' };
const childText = (c) => (c ? `dijete ${c.age} g., ${c.menu ? 'dječji meni' : 'jede kao odrasli'}` : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// db: a store from lib/db.mjs or null; mail: a function that emails one answer, or null.
export const LETTERS_FILE = path.join(ROOT, 'data', 'poruke.jsonl');

export function createServer({ dataFile = path.join(ROOT, 'data', 'odgovori.jsonl'), lettersFile = LETTERS_FILE, adminKey = '', db = null, mail = null } = {}) {
  const file = openFile(dataFile), letterFile = openLetterFile(lettersFile), letters = db ? db.letters : letterFile;
  const zipped = new Map();   // compressed copies of text files, by path and modified time
  const recent = new Map();   // answers per address in the last hour, to stop a flood

  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...headers }); res.end(body); };
  const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

  function serveFile(req, res, urlPath) {
    const rel = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
    const file = path.join(PUBLIC, rel);
    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, 'Stranica nije pronađena.', { 'Content-Type': 'text/plain; charset=utf-8' });
      const type = TYPES[path.extname(file)] || 'application/octet-stream';
      // browsers keep their copy but ask each time whether it is still current, so an edit shows up at once
      const stamp = new Date(Math.floor(st.mtimeMs / 1000) * 1000), headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Last-Modified': stamp.toUTCString() };
      if (new Date(req.headers['if-modified-since'] || 0) >= stamp) return send(res, 304, null, headers);
      // text files travel compressed (Brotli where the browser takes it), which is most of what keeps the site light
      const accepts = req.headers['accept-encoding'] || '', how = !/^text\//.test(type) ? '' : /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : '';
      if (!how) return fs.createReadStream(file).on('error', () => res.destroy()).pipe(res.writeHead(200, { ...headers, 'Content-Length': st.size }));
      const key = how + ':' + file + ':' + st.mtimeMs;
      if (!zipped.has(key)) { const raw = fs.readFileSync(file); zipped.set(key, how === 'br' ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : zlib.gzipSync(raw)); }
      send(res, 200, zipped.get(key), { ...headers, 'Content-Encoding': how, Vary: 'Accept-Encoding' });
    });
  }

  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0; const parts = [];
      req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else parts.push(c); });
      req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
      req.on('error', reject);
    });
  }

  async function takeAnswer(req, res) {
    const who = req.socket.remoteAddress || '?', now = Date.now();
    const times = (recent.get(who) || []).filter((t) => now - t < 3600000);
    if (times.length >= 30) return json(res, 429, { error: 'Previše pokušaja. Pokušajte kasnije.' });
    let input;
    try { input = JSON.parse(await readBody(req, 20000)); } catch { return json(res, 400, { error: 'Odgovor nije stigao u dobrom obliku.' }); }
    if (input && input.website) return json(res, 200, { ok: true }); // the hidden field was filled in: an automated form-filler, quietly ignored
    const checked = checkAnswer(input);
    if (!checked.ok) return json(res, 400, { error: checked.error });
    // three copies, each tried on its own: a failure in one must not lose the answer
    const when = new Date(), copy = async (name, job) => { try { await job(); return true; } catch (e) { console.error(`[rsvp] ${name} copy failed for ${checked.value.guests[0].name}:`, e.message); return false; } };
    const [inDb, inFile, mailed] = await Promise.all([db ? copy('database', () => db.add(checked.value, when)) : false, copy('file', () => file.add(checked.value, when)), mail ? copy('email', () => mail(checked.value, when)) : false]);
    if (!inDb && !inFile && !mailed) return json(res, 500, { error: 'Odgovor nismo uspjeli spremiti. Pokušajte ponovno ili nam se javite.' });
    times.push(now); recent.set(who, times);
    json(res, 200, { ok: true });
  }

  async function takeLetter(req, res) {
    const who = req.socket.remoteAddress || '?', now = Date.now();
    const times = (recent.get(who) || []).filter((t) => now - t < 3600000);
    if (times.length >= 30) return json(res, 429, { error: 'Previše pokušaja. Pokušajte kasnije.' });
    let input;
    try { input = JSON.parse(await readBody(req, 20000)); } catch { return json(res, 400, { error: 'Poruka nije stigla u dobrom obliku.' }); }
    if (input && input.website) return json(res, 200, { ok: true });
    const checked = checkLetter(input);
    if (!checked.ok) return json(res, 400, { error: checked.error });
    // kept in MySQL when there is one and always in the file; never emailed now, so each one stays a surprise for its week
    const when = new Date(), copy = async (name, job) => { try { await job(); return true; } catch (e) { console.error(`[poruka] ${name} copy failed:`, e.message); return false; } };
    const [inDb, inFile] = await Promise.all([db ? copy('database', () => db.letters.add(checked.value, when)) : false, copy('file', () => letterFile.add(checked.value, when))]);
    if (!inDb && !inFile) return json(res, 500, { error: 'Poruku nismo uspjeli spremiti. Pokušajte ponovno.' });
    times.push(now); recent.set(who, times);
    json(res, 200, { ok: true });
  }

  const keyOk = (given) => {
    if (!adminKey || typeof given !== 'string') return false;
    const a = crypto.createHash('sha256').update(given).digest(), b = crypto.createHash('sha256').update(adminKey).digest();
    return crypto.timingSafeEqual(a, b);
  };

  async function listAnswers(res, asCsv) {
    const rows = await (db || file).all(), sum = summarize(rows), post = await letters.counts();
    if (asCsv) {
      const cell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const lines = [['vrijeme', 'dolazi', 'gost', 'prehrana', 'dijete', 'kontakt', 'alergije', 'smjestaj osoba', 'prijevoz osoba', 'prijevoz voznje', 'pjesma'].join(',')];
      for (const r of rows) r.guests.forEach((g, i) => lines.push([r.at, r.attending ? 'da' : 'ne', g.name, g.meal ? MEAL_NAMES[g.meal] : '', childText(g.child), i ? '' : r.contact || '', i ? '' : r.allergies, i || !r.accommodation ? '' : r.accommodation.people, i || !r.transport ? '' : r.transport.people, i || !r.transport ? '' : r.transport.legs.map((l) => LEGS[l]).join(' i '), i ? '' : r.song].map(cell).join(',')));
      return send(res, 200, '﻿' + lines.join('\r\n'), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="odgovori.csv"', 'Cache-Control': 'no-store' });
    }
    // The guest's message is deliberately not shown (nor the CSV): it waits for after the wedding.
    const body = rows.slice().reverse().map((r) => `<tr><td>${esc(new Date(r.at).toLocaleString('hr-HR'))}</td><td>${r.attending ? 'dolazi' : 'ne dolazi'}</td><td>${r.guests.map((g) => esc(g.name) + (g.meal ? ' <small>(' + esc(MEAL_NAMES[g.meal]) + ')</small>' : '') + (g.child ? ' <small>' + esc(childText(g.child)) + '</small>' : '')).join('<br>')}</td><td>${esc(r.contact || '')}</td><td>${esc(r.allergies)}</td><td>${r.accommodation ? r.accommodation.people + ' os.' : ''}</td><td>${r.transport ? r.transport.people + ' os., ' + esc(r.transport.legs.map((l) => LEGS[l]).join(' i ')) : ''}</td><td>${esc(r.song)}</td></tr>`).join('');
    send(res, 200, `<!doctype html><html lang="hr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Odgovori gostiju</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:24px;color:#22324A;background:#EEF0E6}table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #c9cfd4;padding:8px 10px;text-align:left;vertical-align:top}th{background:#F6F7F0}small{color:#4C5A6C}.sum{display:flex;flex-wrap:wrap;gap:8px 22px;margin:0 0 18px;padding:0;list-style:none}.sum b{font-size:22px}</style></head><body>
<h1>Odgovori gostiju</h1>
<ul class="sum"><li>Gostiju dolazi: <b>${sum.guests}</b></li><li>Potvrda: <b>${sum.coming}</b></li><li>Ne dolazi: <b>${sum.notComing}</b></li>${MEALS.map((m) => `<li>Jede ${esc(MEAL_NAMES[m])}: <b>${sum.meals[m]}</b></li>`).join('')}<li>Djece: <b>${sum.children}</b></li><li>Dječji meni: <b>${sum.childMenu}</b></li><li>Smještaj, osoba: <b>${sum.beds}</b></li><li>Prijevoz do Corberonea: <b>${sum.toVenue}</b></li><li>Prijevoz u grad: <b>${sum.toTown}</b></li><li>Poruka uz odgovor: <b>${rows.filter((r) => r.note).length}</b></li><li>Poruka čeka: <b>${post.waiting}</b></li><li>Poruka poslano: <b>${post.sent}</b></li></ul>
<p><a href="odgovori.csv?kljuc=${encodeURIComponent(adminKey)}">Preuzmi kao tablicu (CSV)</a></p>
<table><thead><tr><th>Stiglo</th><th>Odgovor</th><th>Gosti</th><th>Kontakt</th><th>Alergije</th><th>Smještaj</th><th>Prijevoz</th><th>Pjesma</th></tr></thead><tbody>${body || '<tr><td colspan="8">Još nema odgovora.</td></tr>'}</tbody></table></body></html>`, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  }

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/rsvp') return req.method === 'POST' ? takeAnswer(req, res).catch(() => json(res, 500, { error: 'Nešto je pošlo po zlu. Pokušajte ponovno.' })) : json(res, 405, { error: 'Samo slanje.' });
    if (url.pathname === '/api/poruka') return req.method === 'POST' ? takeLetter(req, res).catch(() => json(res, 500, { error: 'Nešto je pošlo po zlu. Pokušajte ponovno.' })) : json(res, 405, { error: 'Samo slanje.' });
    if (url.pathname === '/odgovori' || url.pathname === '/odgovori.csv') return keyOk(url.searchParams.get('kljuc')) ? listAnswers(res, url.pathname.endsWith('.csv')).catch((e) => { console.error('[odgovori]', e.message); send(res, 500, 'Popis trenutno nije dostupan.', { 'Content-Type': 'text/plain; charset=utf-8' }); }) : send(res, 404, 'Stranica nije pronađena.', { 'Content-Type': 'text/plain; charset=utf-8' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    serveFile(req, res, url.pathname);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env, port = Number(env.PORT) || 4173;
  let db = null, mail = null, sendMail = null;
  if (env.MYSQL_URL) db = await (await import('./lib/db.mjs')).openDatabase(env.MYSQL_URL); // stops here with the error if the database cannot be reached
  if (env.SMTP_URL && env.MAIL_TO) {
    const { openMailer, composeMail, composeLetter } = await import('./lib/mail.mjs');
    const send = openMailer({ smtpUrl: env.SMTP_URL, to: env.MAIL_TO, from: env.MAIL_FROM });
    mail = (a, when) => send(composeMail(a, when));
    sendMail = (l) => send(composeLetter(l));
  }
  const lettersFile = env.LETTERS_FILE || LETTERS_FILE;
  // the weekly post: checked now and every hour; it sends only from the Monday after the wedding, once a week
  if (sendMail) {
    const letters = db ? db.letters : openLetterFile(lettersFile);
    const tick = () => sendWeeklyLetter({ store: letters, send: sendMail }).then((l) => { if (l) console.log('[poruka] letter of the week sent, from', l.author); }).catch((e) => console.error('[poruka] weekly send failed:', e.message));
    tick(); setInterval(tick, 3600000).unref();
  }
  createServer({ dataFile: env.DATA_FILE || undefined, lettersFile, adminKey: env.ADMIN_KEY || '', db, mail }).listen(port, () => {
    console.log(`Vjenčanje: http://localhost:${port}`);
    console.log('  baza (MySQL):   ' + (db ? 'spojena' : 'NIJE postavljena (MYSQL_URL): odgovori idu samo u datoteku' + (mail ? ' i na e-poštu' : '')));
    console.log('  e-pošta:        ' + (mail ? 'šalje se na ' + env.MAIL_TO : 'NIJE postavljena (SMTP_URL i MAIL_TO)'));
    console.log('  popis odgovora: ' + (env.ADMIN_KEY ? '/odgovori?kljuc=…' : 'isključen (ADMIN_KEY)'));
    console.log('  poruka tjedna:  ' + (sendMail ? 'šalje se od 26. travnja 2027., jedna tjedno' : 'NIJE uključena (treba e-pošta)'));
  });
}
