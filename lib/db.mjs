// Answers in MySQL. Tables and views are described in db/schema.sql.
import fs from 'node:fs';
import mysql from 'mysql2/promise';

const SCHEMA = new URL('../db/schema.sql', import.meta.url);

/** Opens the database at a mysql:// address and makes sure the tables and views exist. */
export async function openDatabase(url) {
  const pool = mysql.createPool({ uri: url, timezone: 'Z', charset: 'utf8mb4', connectionLimit: 4, connectTimeout: 8000 });
  const statements = fs.readFileSync(SCHEMA, 'utf8').replace(/^--.*$/gm, '').split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
  for (const sql of statements) await pool.query(sql);
  return {
    /** Stores one checked answer. An earlier answer from the same contact name stays in the table, marked superseded. */
    async add(a, when = new Date()) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const contact = a.guests[0].name;
        await conn.execute('UPDATE rsvp_responses SET superseded = 1 WHERE superseded = 0 AND LOWER(contact_name) = LOWER(?)', [contact]);
        const [res] = await conn.execute(
          'INSERT INTO rsvp_responses (received_at, contact_name, attending, guest_count, allergies, wants_accommodation, accommodation_people, transport_people, ride_to_corberon, ride_to_town, phone_or_email, song, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [when, contact, a.attending ? 1 : 0, a.guests.length, a.allergies, a.accommodation ? 1 : 0, a.accommodation ? a.accommodation.people : null, a.transport ? a.transport.people : null, a.transport && a.transport.legs.includes('do-corberona') ? 1 : 0, a.transport && a.transport.legs.includes('u-grad') ? 1 : 0, a.contact, a.song, a.note]);
        for (let i = 0; i < a.guests.length; i++) {
          const g = a.guests[i];
          await conn.execute('INSERT INTO rsvp_guests (response_id, position, full_name, meal, child_age, child_menu) VALUES (?, ?, ?, ?, ?, ?)', [res.insertId, i + 1, g.name, g.meal, g.child ? g.child.age : null, g.child ? (g.child.menu ? 1 : 0) : null]);
        }
        await conn.commit();
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    },
    /** The answers that count, in the same shape the form sends them. */
    async all() {
      const [rows] = await pool.query('SELECT * FROM rsvp_current ORDER BY received_at');
      const [guests] = await pool.query('SELECT g.response_id, g.full_name, g.meal, g.child_age, g.child_menu FROM rsvp_guests g JOIN rsvp_current r ON r.id = g.response_id ORDER BY g.response_id, g.position');
      const byId = new Map(rows.map((r) => [r.id, { at: new Date(r.received_at).toISOString(), attending: !!r.attending, guests: [], allergies: r.allergies, accommodation: r.wants_accommodation ? { people: r.accommodation_people } : null, transport: r.transport_people ? { people: r.transport_people, legs: [r.ride_to_corberon ? 'do-corberona' : null, r.ride_to_town ? 'u-grad' : null].filter(Boolean) } : null, contact: r.phone_or_email, song: r.song, note: r.note }]));
      guests.forEach((g) => byId.get(g.response_id).guests.push({ name: g.full_name, meal: g.meal, child: g.child_age === null ? null : { age: g.child_age, menu: !!g.child_menu } }));
      return [...byId.values()];
    },
    /** Letters for later, with the same methods as the file store in letters.mjs. */
    letters: {
      async add(l, when = new Date()) { await pool.execute('INSERT INTO letters (received_at, author, body) VALUES (?, ?, ?)', [when, l.author, l.body]); },
      async unsent() { const [rows] = await pool.query('SELECT id, received_at, author, body FROM letters WHERE sent_at IS NULL ORDER BY id'); return rows.map((r) => ({ id: r.id, at: new Date(r.received_at).toISOString(), author: r.author, body: r.body })); },
      async markSent(id, when = new Date()) { await pool.execute('UPDATE letters SET sent_at = ? WHERE id = ?', [when, id]); },
      async lastSentAt() { const [[r]] = await pool.query('SELECT MAX(sent_at) AS at FROM letters'); return r.at ? new Date(r.at) : null; },
      async counts() { const [[r]] = await pool.query('SELECT COALESCE(SUM(sent_at IS NULL), 0) AS waiting, COALESCE(SUM(sent_at IS NOT NULL), 0) AS sent FROM letters'); return { waiting: Number(r.waiting), sent: Number(r.sent) }; },
    },
    close: () => pool.end(),
  };
}
