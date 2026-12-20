CREATE TABLE IF NOT EXISTS tarot_room_presence (
  room_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  tab_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  active INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, member_id, tab_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS tarot_room_presence_expiry ON tarot_room_presence(expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS tarot_lobby_admissions ON tarot_lobbies(json_extract(payload,'$.lastAdmissionAt'));
