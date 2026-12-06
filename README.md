# Maja & Filip · 24. 4. 2027.

The wedding invitation site. One page: a painted scroll story at the top (the two of you dancing in a Monet-style water
garden), then the details and a four-step RSVP.

## Run it

```
npm install
npm start                      # http://localhost:4173
npm test
```

It needs Node 20 or newer. Settings are read from the environment (see `.env.example`):

| Setting | What it does |
| --- | --- |
| `MYSQL_URL` | `mysql://user:password@host:3306/database`. Answers are stored here. The tables are created on start. |
| `SMTP_URL`, `MAIL_TO`, `MAIL_FROM` | Every answer is also emailed to `MAIL_TO`, as a copy outside the database. |
| `ADMIN_KEY` | Switches on the private list at `/odgovori?kljuc=<ADMIN_KEY>` (with a CSV download). |
| `DATA_FILE` | A third, local copy: one line per answer (default `data/odgovori.jsonl`, not in git). |
| `PORT` | Default 4173. |

Each answer is written to all the places that are set up, independently: if one fails, the others still get it and the
failure is logged. The guest only sees an error if none of them worked.

## The answers in MySQL

`db/schema.sql` describes everything, with a comment on every column. In short:

- `rsvp_responses`: one row per form sent. `rsvp_guests`: one row per person named in it.
- A guest who answers again under the same name gets a new row; the older one is marked `superseded = 1`.
- Three views give the current picture, and are the easiest thing to query:
  - `rsvp_totals`: one row with all the totals (guests coming, meals by kind, children and how many take the children's menu, beds for the wedding night, seats needed on each ride: church to Corberon, and back to town).
  - `rsvp_guest_list`: every person who is coming, with their meal, their age and seat if a child, and who answered for them.
  - `rsvp_current`: the answers that count (latest per person), including those who cannot come.

```sql
SELECT * FROM rsvp_totals;
SELECT contact_name, note FROM rsvp_current WHERE note <> '';  -- the guests' messages: not shown anywhere until you ask for them

SELECT full_name, meal FROM rsvp_guest_list ORDER BY full_name;
SELECT contact_name, accommodation_people FROM rsvp_current WHERE wants_accommodation = 1;
SELECT contact_name, transport_people, ride_to_corberon, ride_to_town FROM rsvp_current WHERE transport_people IS NOT NULL;
```

## Letters for later

Guests can write the couple a message in the "Poruka za kasnije" box. Messages are not emailed when written: they wait,
unread, in MySQL (table `letters`) or, without MySQL, in `data/poruke.jsonl`. From Monday 26 April 2027 at 09:00 the
server emails one waiting message, picked at random, once a week, until none are left (`lib/letters.mjs`,
`LETTERS_FROM`). This needs the email settings and a server that keeps running; it checks every hour. The private list
shows only how many are waiting and how many were sent, never the text.

## Where things are

- `public/index.html`: all the text of the page, as the couple corrected it (reply by 28 February, times 16:00,
  18:00, 19:30 and ∞ for the party, phone numbers in the footer). The venue is written "u Corberoneu" / "do Corberonea"
  as the couple wrote it; the venue's own site writes "u Corberonu" / "do Corberona".
- `public/css/site.css`: the look of the page below the story and of the captions.
- `public/js/story.js`: the painted story (world, camera path, light of the day, the music-box dance).
- `public/js/paint.js`: turns the 3D scene into brush dabs. `figures.js`, `models.js`, `motion.js`: the couple and the dance
  (`models.js` and `motion.js` are generated data).
- `public/js/site.js`: start-up, countdown, calendar file. `public/js/rsvp.js`: the RSVP steps in the browser.
- `lib/rsvp.mjs`: the checks on an answer. `lib/db.mjs`: MySQL. `lib/mail.mjs`: the email copy.
- `server.mjs`: serves the page and takes answers at `POST /api/rsvp`.

## Weight

A first visit transfers about 0.65 MB. The text of the page is readable after roughly 15 kB; the painting (three.js, the
couple, the dance, four small textures) is fetched afterwards, and not at all on browsers without WebGL or with data
saving switched on, where the invitation shows as plain text.

## Putting it online

Not done yet. It needs a host that runs Node, a MySQL database, an SMTP account for the email copy, a domain, and
`ADMIN_KEY` set to a long random value.

## Credits

- Dance motion: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), subjects 60 and 61.
- Characters: Microsoft Rocketbox Avatar Library, MIT License, Copyright (c) 2020 Microsoft.
- three.js r128, MIT License.
