import http from "node:http";
import { currentRelease } from "./public/handbook-data.js";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./server/local-db.mjs";
import { listen, listenOnLocalhost, closeListeners } from "./server/listeners.mjs";
import { routeApi } from "./server/api.mjs";
import { actionBodyMaxBytes } from "./server/lobby.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, "public");
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".webp": "image/webp",
  ".png": "image/png", ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2", ".svg": "image/svg+xml"
};
const assets = new Map(readdirSync(publicRoot, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && contentTypes[path.extname(entry.name)] && !entry.name.startsWith("."))
  .map(entry => {
    const absolute = path.join(entry.parentPath || entry.path, entry.name);
    return ["/" + path.relative(publicRoot, absolute).split(path.sep).join("/"), absolute];
  }));

async function api(req, res, db) {
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > actionBodyMaxBytes) {
        res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "요청이 너무 커요." }));
        return;
      }
      chunks.push(chunk);
    }
    const origin = process.env.PUBLIC_ORIGIN || "http://" + (req.headers.host || "local.test");
    const request = new Request(new URL(req.url, origin), {
      method: req.method, headers: req.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined
    });
    const reply = await routeApi(request, db);
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "요청을 처리하지 못했어요." }));
  }
}

function staticFile(req, res) {
  const pathname = new URL(req.url, "http://local.test").pathname;
  const file = assets.get(pathname === "/" ? "/index.html" : pathname);
  if (!file || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { "Content-Type": contentTypes[path.extname(file)] || "application/octet-stream",
    "Cache-Control": pathname.startsWith("/cards/") || pathname.startsWith("/fonts/") ? "public, max-age=86400" : "no-cache",
    "Content-Security-Policy":"script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" });
  res.end(req.method === "HEAD" ? undefined : readFileSync(file));
}

export function createLocalServer(db) {
  return http.createServer((req, res) => {
    if (req.url.startsWith("/api/")) return api(req, res, db);
    staticFile(req, res);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4179);
  const host = process.env.HOST || "127.0.0.1";
  const db = openDatabase(process.env.TAROT_DB || path.join(root, "data", "tables.sqlite"));
  const preview = process.env.TAROT_AUTO_PORT === "1";
  try {
    const servers = preview
      ? await listenOnLocalhost(() => createLocalServer(db), process.env.PORT)
      : [await listen(createLocalServer(db), port, host)];
    const actualPort = servers[0].address().port;
    if (preview && process.send) {
      let stopping = false;
      const stopPreview = () => {
        if (stopping) return;
        stopping = true;
        closeListeners(servers).then(() => db.close());
      };
      if (process.connected) {
        process.once("disconnect", stopPreview);
        process.send({ ready: true, port: actualPort }, error => { if (error) stopPreview(); });
      } else {
        stopPreview();
      }
    } else {
      const displayHost = preview ? "localhost" : host;
      const displayPort = actualPort === 80 ? "" : ":" + actualPort;
      console.log("람타로 (RahmTarot) 정식 버전 " + currentRelease.version + "  http://" + displayHost + displayPort + "/");
      if (process.connected) process.send({ ready: true, port: actualPort });
    }
  } catch (error) {
    console.error("서버를 시작하지 못했어요.", error.message);
    process.exitCode = 1;
    db.close();
    if (process.connected) process.disconnect();
  }
}
