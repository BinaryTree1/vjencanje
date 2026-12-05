// Letters for later: guests write the couple a message, and after the wedding one of them, picked at random, is emailed
// each week. Here: checking a letter, the local file store, and the weekly pick. The MySQL store is in db.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const LETTERS_FROM = new Date('2027-04-26T07:00:00Z'); // the Monday after the wedding, 09:00 in Zagreb
const WEEK = 7 * 24 * 3600 * 1000;

const text = (v, max, lines = false) => (typeof v === 'string' ? v.replace(lines ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');

/** Checks one letter. Returns { ok: true, value: { author, body } } or { ok: false, error } with a message for the guest. */
export function checkLetter(input) {
  const a = input && typeof input === 'object' ? input : {};
  const author = text(a.author, 80), body = text(a.body, 2000, true);
  if (author.length < 2) return { ok: false, error: 'Upišite svoje ime.' };
  if (body.length < 3) return { ok: false, error: 'Napišite poruku.' };
  return { ok: true, value: { author, body } };
}

/** The letters file: one line per letter written, and one line each time a letter is sent. Same methods as db.letters. */
export function openLetterFile(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const read = async () => (fs.existsSync(file) ? (await fs.promises.readFile(file, 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const state = async () => {
    const rows = await read(), sent = new Map(rows.filter((r) => r.sent).map((r) => [r.sent, r.at]));
    return { letters: rows.filter((r) => r.id).map((r) => ({ ...r, sentAt: sent.get(r.id) || null })), sent };
  };
  return {
    async add(value, when = new Date()) { await fs.promises.appendFile(file, JSON.stringify({ id: crypto.randomUUID(), at: when.toISOString(), ...value }) + '\n'); },
    async unsent() { return (await state()).letters.filter((l) => !l.sentAt); },
    async markSent(id, when = new Date()) { await fs.promises.appendFile(file, JSON.stringify({ sent: id, at: when.toISOString() }) + '\n'); },
    async lastSentAt() { const at = [...(await state()).sent.values()].sort().pop(); return at ? new Date(at) : null; },
    async counts() { const { letters } = await state(); return { waiting: letters.filter((l) => !l.sentAt).length, sent: letters.filter((l) => l.sentAt).length }; },
  };
}

/** One tick of the weekly post: from LETTERS_FROM on, at most one letter a week, picked at random from those not yet sent.
 *  Returns the letter it sent, or null. Run it every hour; a tick that comes too early does nothing. */
export async function sendWeeklyLetter({ store, send, now = new Date(), from = LETTERS_FROM, random = Math.random }) {
  if (now < from) return null;
  const last = await store.lastSentAt();
  if (last && now - last < WEEK) return null;
  const waiting = await store.unsent();
  if (!waiting.length) return null;
  const letter = waiting[Math.floor(random() * waiting.length)];
  await send(letter);
  await store.markSent(letter.id, now);
  return letter;
}
