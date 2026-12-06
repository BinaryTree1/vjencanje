// RSVP answers: checking what a guest sent, the local file copy, and the totals for the couple.
// The database copy is in db.mjs, the email copy in mail.mjs.
import fs from 'node:fs';
import path from 'node:path';

export const MEALS = ['sve', 'vegetarijanski', 'veganski', 'bez-glutena'];
// The rides the couple organises, with their names for the email and the list.
export const LEGS = { 'do-corberona': 'od crkve do Corberonea', 'u-grad': 'natrag u grad' };
// Every child gets their own seat; the only question is the children's menu (child.menu) or the regular meal.
const MAX_GUESTS = 8;

// Trimmed text of limited length. Control characters are taken out (line breaks stay only where asked: the note),
// so a name can never break an email subject or a table.
const text = (v, max, lines = false) => (typeof v === 'string' ? v.replace(lines ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max) : '');

/** Checks one answer. Returns { ok: true, value } with a clean copy, or { ok: false, error } with a message for the guest. */
export function checkAnswer(input) {
  const a = input && typeof input === 'object' ? input : {};
  if (typeof a.attending !== 'boolean') return { ok: false, error: 'Odaberite dolazite li.' };
  if (!Array.isArray(a.guests) || a.guests.length < 1 || a.guests.length > MAX_GUESTS) return { ok: false, error: 'Upišite između jednog i osam gostiju.' };
  const guests = [];
  for (const g of a.guests) {
    const name = text(g && g.name, 80);
    if (name.length < 2) return { ok: false, error: 'Upišite ime i prezime svakog gosta.' };
    let child = null;
    if (a.attending && g.child && typeof g.child === 'object') {
      const age = Number(g.child.age);
      if (!Number.isInteger(age) || age < 0 || age > 17) return { ok: false, error: 'Upišite dob svakog djeteta, od 0 do 17.' };
      child = { age, menu: g.child.menu !== false }; // the children's menu unless the regular meal was chosen
    }
    // A child on the children's menu has no meal of their own; everyone else coming picks one.
    const meal = a.attending && !(child && child.menu) ? (MEALS.includes(g.meal) ? g.meal : null) : null;
    if (a.attending && !meal && !(child && child.menu)) return { ok: false, error: 'Odaberite prehranu za svakog gosta.' };
    guests.push({ name, meal, child });
  }
  let accommodation = null;
  if (a.attending && a.accommodation && typeof a.accommodation === 'object') {
    const people = Number(a.accommodation.people);
    if (!Number.isInteger(people) || people < 1 || people > guests.length) return { ok: false, error: 'Broj osoba za smještaj nije dobar.' };
    accommodation = { people }; // only the wedding night, Saturday to Sunday, is offered
  }
  let transport = null;
  if (a.attending && a.transport && typeof a.transport === 'object') {
    const people = Number(a.transport.people);
    const legs = Array.isArray(a.transport.legs) ? Object.keys(LEGS).filter((l) => a.transport.legs.includes(l)) : [];
    if (!Number.isInteger(people) || people < 1 || people > guests.length) return { ok: false, error: 'Broj osoba za prijevoz nije dobar.' };
    if (!legs.length) return { ok: false, error: 'Odaberite barem jednu vožnju.' };
    transport = { people, legs };
  }
  const contact = a.attending ? text(a.contact, 120) : '';
  if (accommodation && contact.length < 5) return { ok: false, error: 'Za smještaj upišite telefon ili email, da vam javimo prijedlog.' };
  return {
    ok: true,
    value: { attending: a.attending, guests, allergies: a.attending ? text(a.allergies, 300) : '', accommodation, transport, contact, song: a.attending ? text(a.song, 120) : '', note: text(a.note, 600, true) },
  };
}

/** The answers file: a plain local copy, one line per answer with the time it arrived. Same add/all as the database. */
export function openFile(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return {
    async add(value, when = new Date()) { await fs.promises.appendFile(file, JSON.stringify({ at: when.toISOString(), ...value }) + '\n'); },
    async all() {
      if (!fs.existsSync(file)) return [];
      return latestPerGuest((await fs.promises.readFile(file, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    },
  };
}

/** A guest may answer again to change their mind: the latest answer under the same first name wins. */
export function latestPerGuest(rows) {
  const byName = new Map();
  for (const r of rows) byName.set(r.guests[0].name.toLowerCase(), r);
  return [...byName.values()];
}

/** Totals for the couple: who is coming, meals, children, accommodation, and seats needed on each ride. */
export function summarize(rows) {
  const coming = rows.filter((r) => r.attending), meals = Object.fromEntries(MEALS.map((m) => [m, 0]));
  let guests = 0, beds = 0, children = 0, childMenu = 0, toVenue = 0, toTown = 0;
  for (const r of coming) {
    guests += r.guests.length;
    r.guests.forEach((g) => { if (g.meal) meals[g.meal] += 1; if (g.child) { children += 1; if (g.child.menu) childMenu += 1; } });
    if (r.accommodation) beds += r.accommodation.people;
    if (r.transport) { if (r.transport.legs.includes('do-corberona')) toVenue += r.transport.people; if (r.transport.legs.includes('u-grad')) toTown += r.transport.people; }
  }
  return { answers: rows.length, coming: coming.length, notComing: rows.length - coming.length, guests, meals, children, childMenu, beds, toVenue, toTown };
}
