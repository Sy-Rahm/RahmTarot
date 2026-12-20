import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = path.join(root, "public");
const contentTypes = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".webp":"image/webp", ".png":"image/png", ".txt":"text/plain; charset=utf-8", ".woff2":"font/woff2", ".svg":"image/svg+xml", ".json":"application/json" };
const assets = {};
async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (entry.isSymbolicLink() || entry.name.startsWith(".")) throw new Error("Unexpected public entry: " + entry.name);
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { await walk(file); continue; }
    const key = "/" + path.relative(publicDir, file).split(path.sep).join("/");
    const type = contentTypes[path.extname(file)];
    if (!type) throw new Error("Unexpected asset: " + file);
    const bytes = await fs.readFile(file);
    assets[key] = [type, bytes.toString(type.startsWith("text/") ? "utf8" : "base64")];
  }
}
await walk(publicDir);
// The host accepts one Worker entry file. Keep the server modules in separate
// lexical scopes so a name used by different modules still refers to its owner.
const modules = [];
const moduleIds = new Map();
const active = new Set();
async function bundleLocalModule(filename) {
  if (moduleIds.has(filename)) return moduleIds.get(filename);
  if (active.has(filename)) throw new Error("Circular server import: " + filename);
  active.add(filename);
  let source = await fs.readFile(filename, "utf8");
  const imports = /^import\s*\{([^}]*)\}\s*from\s*["'](\.\.?\/[^"']+)["'];?[ \t]*$/gm;
  for (const match of [...source.matchAll(imports)]) {
    const imported = await bundleLocalModule(path.resolve(path.dirname(filename), match[2]));
    const names = match[1].replace(/\s+as\s+/g, ": ");
    source = source.replace(match[0], () => "const {" + names + "} = " + imported + ";");
  }
  const exports = [];
  source = source.replace(/^export ((?:async )?(?:const|function|class) (\w+))/gm, (_, declaration, name) => {
    exports.push(name);
    return declaration;
  });
  if (/^(?:import|export)\s/m.test(source)) throw new Error("Unsupported Worker module syntax: " + filename);
  const id = "module" + modules.length;
  modules.push("const " + id + " = (() => {\n" + source + "\nreturn {" + exports.join(", ") + "};\n})();");
  active.delete(filename);
  moduleIds.set(filename, id);
  return id;
}
const apiModule = await bundleLocalModule(path.join(root, "server", "api.mjs"));
const entry = `export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) return ${apiModule}.routeApi(request, env.DB);
    const asset = assets[path === "/" ? "/index.html" : path];
    if (!Array.isArray(asset) || !["GET","HEAD"].includes(request.method)) return new Response("Not found", { status:404 });
    const [type,content] = asset;
    const body = request.method === "HEAD" ? null : type.startsWith("text/") ? content : Uint8Array.from(atob(content), c => c.charCodeAt(0));
    return new Response(body, { headers: { "Content-Type":type, "Content-Security-Policy":"script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'", "X-Content-Type-Options":"nosniff", "Referrer-Policy":"same-origin", "Cache-Control":path.startsWith("/cards/") || path.startsWith("/fonts/") ? "public, max-age=86400" : "no-cache" } });
  }
};`;
await fs.mkdir(path.join(root,"dist","server"),{recursive:true});
await fs.writeFile(path.join(root,"dist","server","index.js"),modules.join("\n")+ "\nconst assets = " + JSON.stringify(assets) + ";\n" + entry + "\n");
await fs.cp(path.join(root,"drizzle"),path.join(root,"dist","drizzle"),{recursive:true});
console.log(Object.keys(assets).length + " assets, server build ready");
