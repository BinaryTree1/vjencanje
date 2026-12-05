-- RSVP answers for the wedding of Maja and Filip (24 April 2027).
-- The server creates these on start; the file can also be run by hand. Written to be easy to query, by a person or by an AI:
-- two tables hold the answers, three views give the current picture.

CREATE TABLE IF NOT EXISTS rsvp_responses (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  received_at DATETIME NOT NULL COMMENT 'When the answer arrived (UTC)',
  contact_name VARCHAR(80) NOT NULL COMMENT 'The person who filled in the form: the first guest listed',
  attending TINYINT(1) NOT NULL COMMENT '1 = coming, 0 = cannot come',
  guest_count TINYINT UNSIGNED NOT NULL COMMENT 'How many people this answer covers (1 when not coming)',
  allergies VARCHAR(300) NOT NULL DEFAULT '' COMMENT 'Free text, for the whole party',
  wants_accommodation TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = asked for a place to stay',
  accommodation_people TINYINT UNSIGNED NULL COMMENT 'For how many people, when wants_accommodation = 1',
  night_friday_to_saturday TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Wants the night before the wedding (23 to 24 April 2027)',
  night_saturday_to_sunday TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Wants the wedding night (24 to 25 April 2027)',
  phone_or_email VARCHAR(120) NOT NULL DEFAULT '' COMMENT 'How to reach this guest: about accommodation, and to send photos afterwards. Optional, required with accommodation',
  song VARCHAR(120) NOT NULL DEFAULT '' COMMENT 'Song request',
  note VARCHAR(600) NOT NULL DEFAULT '' COMMENT 'Message to the couple',
  superseded TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = the same contact_name answered again later; count only rows with 0',
  KEY by_contact (contact_name),
  KEY by_current (superseded)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One row per RSVP form sent. Use rsvp_current for the answers that count.';

CREATE TABLE IF NOT EXISTS rsvp_guests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  response_id INT UNSIGNED NOT NULL COMMENT 'The answer this guest belongs to',
  position TINYINT UNSIGNED NOT NULL COMMENT '1 = the person who answered, 2 and up = their company',
  full_name VARCHAR(80) NOT NULL,
  meal ENUM('sve', 'vegetarijanski', 'veganski', 'bez-glutena') NULL COMMENT 'sve = eats everything; NULL when not coming',
  child_age TINYINT UNSIGNED NULL COMMENT 'Age in years when this guest is a child (0 to 17); NULL for adults',
  child_seat ENUM('svoje', 'krilo') NULL COMMENT 'For a child: svoje = needs their own seat at the table, krilo = sits on a lap',
  KEY by_response (response_id),
  CONSTRAINT guest_of_response FOREIGN KEY (response_id) REFERENCES rsvp_responses (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='One row per person named in an RSVP answer.';

CREATE OR REPLACE VIEW rsvp_current AS
SELECT id, received_at, contact_name, attending, guest_count, allergies, wants_accommodation, accommodation_people,
       night_friday_to_saturday, night_saturday_to_sunday, phone_or_email, song, note
FROM rsvp_responses
WHERE superseded = 0;

CREATE OR REPLACE VIEW rsvp_guest_list AS
SELECT g.full_name, g.meal, g.child_age, g.child_seat, r.contact_name AS answered_by, r.allergies AS party_allergies, r.wants_accommodation, r.received_at
FROM rsvp_guests g
JOIN rsvp_responses r ON r.id = g.response_id
WHERE r.superseded = 0 AND r.attending = 1;

CREATE OR REPLACE VIEW rsvp_totals AS
SELECT
  COUNT(*) AS answers,
  COALESCE(SUM(attending = 1), 0) AS answers_coming,
  COALESCE(SUM(attending = 0), 0) AS answers_not_coming,
  COALESCE(SUM(IF(attending = 1, guest_count, 0)), 0) AS guests_coming,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE meal = 'sve') AS meals_everything,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE meal = 'vegetarijanski') AS meals_vegetarian,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE meal = 'veganski') AS meals_vegan,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE meal = 'bez-glutena') AS meals_gluten_free,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE child_age IS NOT NULL) AS children,
  (SELECT COUNT(*) FROM rsvp_guest_list WHERE child_seat = 'krilo') AS children_on_lap,
  COALESCE(SUM(IF(wants_accommodation = 1, accommodation_people, 0)), 0) AS accommodation_people,
  COALESCE(SUM(IF(night_friday_to_saturday = 1, accommodation_people, 0)), 0) AS beds_friday_night,
  COALESCE(SUM(IF(night_saturday_to_sunday = 1, accommodation_people, 0)), 0) AS beds_saturday_night
FROM rsvp_responses
WHERE superseded = 0;


CREATE TABLE IF NOT EXISTS letters (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  received_at DATETIME NOT NULL COMMENT 'When the guest wrote it (UTC)',
  author VARCHAR(80) NOT NULL COMMENT 'Who wrote it, as they gave their name',
  body VARCHAR(2000) NOT NULL COMMENT 'The message to the couple',
  sent_at DATETIME NULL COMMENT 'When it was emailed to the couple as the letter of the week (UTC); NULL = still waiting',
  KEY by_sent (sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Letters for later: after the wedding one waiting letter, picked at random, is emailed each week.';
