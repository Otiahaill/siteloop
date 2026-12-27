-- Official Letterhead can be a written letter or a blank printable stationery sheet.
ALTER TABLE documents ADD COLUMN letterhead_mode TEXT NOT NULL DEFAULT 'letter';
