import { fromPages, pagesResponse, preflight } from "./pages.mjs";
import { lobbyApi, readActionBody } from "./lobby.mjs";
import { applyAction, newTable, tableView, TableError } from "./table.mjs";

const json = (value, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const isUuid = value => typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const summary = (row, state = JSON.parse(row.payload)) => tableView(row.id, row.revision, state);
const recentTableActions = (row, state) => state.recentActions ?? (row.last_action ? [row.last_action] : []);

export async function routeApi(request, db) {
  if (request.method === "OPTIONS") return preflight(request);
  const pages = fromPages(request);
  if (request.method === "POST" && !pages) {
    const origin = request.headers.get("Origin");
    if (request.headers.get("Sec-Fetch-Site") === "cross-site" || (origin && origin !== new URL(request.url).origin))
      return Response.json({error:"같은 사이트에서 다시 시도해 주세요."},{status:403});
  }
  const response = await dispatch(request, db);
  return pages ? pagesResponse(response) : response;
}

async function dispatch(request, db) {
  try {
    const path = new URL(request.url).pathname;
    if (path === "/api/session" || path.startsWith("/api/lobbies")) return await lobbyApi(request, db);
    if (path === "/api/tables" && request.method === "POST") {
      const id = crypto.randomUUID();
      const key = crypto.randomUUID();
      const state = newTable();
      await db.prepare("INSERT INTO tarot_tables (id, editor, revision, payload, last_action) VALUES (?, ?, 0, ?, '')")
        .bind(id, key, JSON.stringify(state)).run();
      return json({ table: tableView(id, 0, state), editor: key }, 201);
    }
    const match = /^\/api\/tables\/([a-f0-9-]{36})(\/actions)?$/.exec(path);
    if (!match || !isUuid(match[1])) throw new TableError(404, "테이블 주소를 확인해 주세요.");
    const row = await db.prepare("SELECT id, editor, revision, payload, last_action FROM tarot_tables WHERE id = ?").bind(match[1]).first();
    if (!row) throw new TableError(404, "이 테이블을 찾을 수 없어요.");
    if (!match[2] && request.method === "GET") return json({ table: summary(row) });
    if (!match[2] || request.method !== "POST") throw new TableError(405, "사용할 수 없는 요청 방식이에요.");
    if (request.headers.get("Authorization") !== "Bearer " + row.editor) throw new TableError(403, "이 화면에서는 필드를 볼 수만 있어요.");
    const data = await readActionBody(request);
    if (!Number.isInteger(data.revision)) throw new TableError(400, "다시 시도해 주세요.");
    const state = JSON.parse(row.payload);
    const previousActions = recentTableActions(row, state);
    if (previousActions.includes(data.actionId)) return json({ table: summary(row, state) });
    if (data.revision !== row.revision) return json({ error: "다른 화면에서 테이블이 바뀌었어요.", table: summary(row, state) }, 409);
    const next = applyAction(state, data);
    next.recentActions = [...previousActions.slice(-127), data.actionId];
    const result = await db.prepare("UPDATE tarot_tables SET payload = ?, revision = revision + 1, last_action = ? WHERE id = ? AND revision = ?")
      .bind(JSON.stringify(next), data.actionId, row.id, row.revision).run();
    if (!result.meta.changes) {
      const latest = await db.prepare("SELECT id, revision, payload, last_action FROM tarot_tables WHERE id = ?").bind(row.id).first();
      const latestState = JSON.parse(latest.payload);
      const latestView = summary(latest, latestState);
      if (recentTableActions(latest, latestState).includes(data.actionId)) return json({ table: latestView });
      return json({ error: "필드를 새로 불러왔어요. 다시 시도해 주세요.", table: latestView }, 409);
    }
    return json({ table: tableView(row.id, row.revision + 1, next) });
  } catch (error) {
    if (!(error instanceof TableError)) console.error("Tarot table API:", error.message);
    return json({ error: error instanceof TableError ? error.message : "테이블에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." }, error instanceof TableError ? error.status : 500);
  }
}
