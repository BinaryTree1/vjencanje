// Every answer is also sent by email, as a second copy outside the database.
import nodemailer from 'nodemailer';

const MEAL = { sve: 'sve', vegetarijanski: 'vegetarijanski', veganski: 'veganski', 'bez-glutena': 'bez glutena' };
const NIGHT = { 'pet-sub': 'petak na subotu', 'sub-ned': 'subota na nedjelju' };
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
  if (a.accommodation) lines.push('', `Smještaj: za ${a.accommodation.people} os., ${a.accommodation.nights.map((n) => NIGHT[n]).join(' i ')}`);
  if (a.contact) lines.push('', 'Kontakt: ' + a.contact);
  if (a.song) lines.push('', 'Pjesma: ' + a.song);
  if (a.note) lines.push('', 'Poruka:', a.note);
  lines.push('', 'Stiglo: ' + when.toISOString(), '', '--- podaci ---', JSON.stringify({ at: when.toISOString(), ...a }));
  return {
    subject: `Potvrda dolaska: ${a.guests[0].name} (${a.guests.length}), ${a.attending ? 'dolazi' : 'ne dolazi'}`,
    text: lines.join('\n'),
  };
}

/** Returns a function that emails one answer through the SMTP server at smtpUrl (smtps://user:password@host). */
export function openMailer({ smtpUrl, to, from }) {
  const transport = nodemailer.createTransport(smtpUrl, { connectionTimeout: 8000, socketTimeout: 10000 });
  return (a, when) => transport.sendMail({ from: from || to, to, ...composeMail(a, when) });
}
