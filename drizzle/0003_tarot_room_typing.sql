CREATE TABLE IF NOT EXISTS tarot_room_typing (
  room_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  tab_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, member_id, tab_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS tarot_room_typing_expiry ON tarot_room_typing(expires_at);
