import { TableError } from "./table.mjs";

export const presenceGraceMs = 90_000;

// A document owns only its own lease. Sequence numbers survive reordering of
// an in-flight heartbeat, a pagehide beacon and a back/forward-cache restore.
export async function updatePresence(db, roomId, key, data) {
  if (typeof data.tabId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.tabId) ||
      !Number.isSafeInteger(data.sequence) || data.sequence < 1 || typeof data.active !== "boolean") {
    throw new TableError(400, "탭 접속 정보를 확인해 주세요.");
  }
  const now = Date.now();
  const changed = await db.prepare(`INSERT INTO tarot_room_presence(room_id, member_id, tab_id, sequence, active, expires_at)
    SELECT l.id, json_extract(m.value,'$.id'), ?, ?, ?,
      CASE WHEN ? = 1 THEN ? ELSE COALESCE(json_extract(m.value,'$.admittedAt'),0) + ? END
    FROM tarot_lobbies l, json_each(l.payload,'$.members') m
    WHERE l.id = ? AND json_extract(m.value,'$.key') = ?
    ON CONFLICT(room_id, member_id, tab_id) DO UPDATE SET sequence = excluded.sequence,
      active = excluded.active, expires_at = CASE
        WHEN excluded.active = 1 OR (tarot_room_presence.active = 1 AND tarot_room_presence.expires_at > ?) THEN ?
        ELSE tarot_room_presence.expires_at END
    WHERE excluded.sequence > tarot_room_presence.sequence`)
    .bind(data.tabId, data.sequence, Number(data.active), Number(data.active), now + presenceGraceMs,
      presenceGraceMs, roomId, key, now, now + presenceGraceMs).run();
  if (!changed.meta.changes) {
    const access = await db.prepare(`SELECT json_extract(payload,'$.closed') AS closed,
      EXISTS (SELECT 1 FROM json_each(payload,'$.members') m WHERE json_extract(m.value,'$.key') = ?) AS joined
      FROM tarot_lobbies WHERE id = ?`).bind(key, roomId).first();
    if (!access || access.closed) throw new TableError(404, "이미 종료한 방이에요.");
    if (!access.joined) throw new TableError(403, "로비에 먼저 입장해 주세요.");
  } else if (data.sequence === 1) {
    // Keep recent expired sequences long enough to reject delayed requests.
    await db.prepare("DELETE FROM tarot_room_presence WHERE expires_at < ?").bind(now - 86_400_000).run();
  }
}

// Only membership metadata enters the directory. A lease is counted once per
// member even when several tabs share one cookie. A new admission briefly
// counts as present while its first board document is loading.
export async function personalRooms(db, key) {
  const {results} = await db.prepare(`SELECT l.id, json_extract(l.payload,'$.name') AS name FROM tarot_lobbies l
    WHERE EXISTS (SELECT 1 FROM json_each(l.payload,'$.members') m WHERE json_extract(m.value,'$.key') = ?)
    ORDER BY l.rowid DESC`).bind(key).all();
  return results;
}

export function guestIsOnline(active, admittedAt, now) {
  return active === 1 || (active == null && admittedAt > now - presenceGraceMs);
}

export async function roomOccupancy(db, roomId = null) {
  const now = Date.now();
  // Seek active room IDs first. Old saved readings need no queue/field parsing
  // on each public-directory poll, even as the owner's room history grows.
  const filter = roomId !== null ? "l.id = ?" : `l.id IN (
    SELECT room_id FROM tarot_room_presence WHERE expires_at > ?
    UNION ALL SELECT id FROM tarot_lobbies WHERE json_extract(payload,'$.lastAdmissionAt') > ?)`;
  const bindings = roomId !== null ? [now, roomId] : [now, now, now - presenceGraceMs];
  const {results} = await db.prepare(`SELECT l.id, json_extract(l.payload,'$.name') AS name,
      json_extract(l.payload,'$.listed') AS listed, json_type(l.payload,'$.lock') = 'object' AS locked,
      m.key = 0 AS is_reader,
      json_extract(m.value,'$.id') AS member_id, json_extract(m.value,'$.admittedAt') AS admitted_at,
      MAX(p.active) AS tab_active,
      json_extract(l.payload,'$.active.memberId') IS json_extract(m.value,'$.id')
        OR EXISTS (SELECT 1 FROM json_each(l.payload,'$.queue') q
                   WHERE json_extract(q.value,'$.memberId') = json_extract(m.value,'$.id'))
        OR EXISTS (SELECT 1 FROM json_each(l.payload,'$.active.board.participants') g
                   WHERE json_extract(g.value,'$.id') = json_extract(m.value,'$.id')) AS protected_seat
    FROM tarot_lobbies l JOIN json_each(l.payload,'$.members') m
      LEFT JOIN tarot_room_presence p ON p.room_id = l.id AND p.member_id = json_extract(m.value,'$.id') AND p.expires_at > ?
    WHERE ${filter}
    GROUP BY l.rowid, m.key ORDER BY l.rowid DESC, m.key`).bind(...bindings).all();
  const byRoom = new Map();
  for (const row of results) {
    let stat = byRoom.get(row.id);
    if (!stat) {
      stat = {id:row.id, name:row.name, listed:Boolean(row.listed), locked:Boolean(row.locked),
        guestCount:0, onlineGuestCount:0, retained:false, reclaimableId:null};
      byRoom.set(row.id, stat);
    }
    const admitted = row.admitted_at > now - presenceGraceMs;
    const retained = row.tab_active !== null || admitted;
    stat.retained ||= retained;
    if (row.is_reader) continue;
    stat.guestCount++;
    if (guestIsOnline(row.tab_active, row.admitted_at, now)) stat.onlineGuestCount++;
    if (!retained && !row.protected_seat && !stat.reclaimableId) stat.reclaimableId = row.member_id;
  }
  return byRoom;
}
