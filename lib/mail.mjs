// Email to the couple: every RSVP answer, as a second copy outside the database, and the letter of the week.
import nodemailer from 'nodemailer';
import { LEGS } from './rsvp.mjs';

const MEAL = { sve: 'sve', vegetarijanski: 'vegetarijanski', veganski: 'veganski', 'bez-glutena': 'bez glutena' };
const SEAT = { svoje: 'svoje mjesto', krilo: 'u krilu' };

/** The email for one answer: a readable summary, then the answer as data. */
export function composeMail(a, when = new Date()) {
  const lines = [
    a.attending ? 'DOLAZI' : 'NE DOLAZI',
    '',
    'Gosti:',
    ...a.guests.map((g, i) => `  ${i + 1}. ${g.name}${g.meal ? ' (' + MEAL[g.meal] + ')' : ''}${g.child ? `, dijete ${g.child.age} g., ${SEAT[g.child.seat]}` : ''}`),
  ];
  if (a.allergies) lines.push('', 'Alergije: ' + a.allergies);
  if (a.accommodation) lines.push('', `Smještaj: za ${a.accommodation.people} os., subota na nedjelju`);
  if (a.transport) lines.push('', `Prijevoz: za ${a.transport.people} os., ${a.transport.legs.map((l) => LEGS[l]).join(' i ')}`);
  if (a.contact) lines.push('', 'Kontakt: ' + a.contact);
  if (a.song) lines.push('', 'Pjesma: ' + a.song);
  if (a.note) lines.push('', 'Poruka:', a.note);
  lines.push('', 'Stiglo: ' + when.toISOString(), '', '--- podaci ---', JSON.stringify({ at: when.toISOString(), ...a }));
  return {
    subject: `Potvrda dolaska: ${a.guests[0].name} (${a.guests.length}), ${a.attending ? 'dolazi' : 'ne dolazi'}`,
    text: lines.join('\n'),
  };
}

/** The email for the letter of the week. */
export function composeLetter(l) {
  const written = new Date(l.at).toLocaleDateString('hr-HR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zagreb' });
  return { subject: `Poruka tjedna od ${l.author}`, text: `${l.body}\n\n${l.author}, ${written}` };
}

/** Returns a function that emails one composed message ({ subject, text }) to the couple through the SMTP server at
 *  smtpUrl (smtps://user:password@host). */
export function openMailer({ smtpUrl, to, from }) {
  const transport = nodemailer.createTransport(smtpUrl, { connectionTimeout: 8000, socketTimeout: 10000 });
  return (message) => transport.sendMail({ from: from || to, to, ...message });
}
