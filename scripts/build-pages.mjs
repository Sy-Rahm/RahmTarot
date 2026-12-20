import { mkdir, readdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = join(root, "public");
const out = join(root, "dist", "pages");
const base = "/RahmTarot/";
const api = "https://rahmtarot.syrahm.chatgpt.site";
const policy = "script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self' " + api;

function render(name, body) {
  if(name==="transport.js") return body
    .replace('apiOrigin = ""', 'apiOrigin = ' + JSON.stringify(api))
    .replace('siteRoot = "/"', 'siteRoot = ' + JSON.stringify(base));
  // Atlas keys are card identities shared with the server. Only presentation URLs change.
  if (name==="atlas-data.js") return body;
  if (name.endsWith(".html")) {
    body = body.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="'+policy+'">\n  <meta name="referrer" content="same-origin">');
  }
  return body.replace(/(href=["'])\/(?=["'])/g,"$1"+base)
    .replace(/(["'(\x60])\/(?=(?:art|fonts|cards)\/|[\w.-]+\.(?:js|css|html)\b)/g, "$1"+base);
}

const paths = new Set([".nojekyll"]);
await mkdir(out, {recursive:true});
for(const entry of await readdir(source, {recursive:true,withFileTypes:true})){
  if(entry.name.startsWith(".") || entry.isSymbolicLink()) throw Error("Unexpected public entry: "+entry.name);
  if(!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  const name = relative(source, file);
  const target = join(out, name);
  await mkdir(dirname(target),{recursive:true});
  if(/\.(?:html|css|js)$/.test(name)) {
    await writeFile(target, render(name, await readFile(file, "utf8")));
  } else if(/\.(?:svg|webp|png|woff2|txt)$/.test(name)) {
    await copyFile(file, target);
  } else throw Error("Unexpected web asset: "+name);
  paths.add(name);
}
await writeFile(join(out,".nojekyll"),"\n");
for(const entry of await readdir(out,{recursive:true,withFileTypes:true})){
  if(entry.isDirectory()) continue;
  const name = relative(out,join(entry.parentPath,entry.name));
  if(!paths.has(name)||entry.isSymbolicLink()) throw Error("Unexpected release file: "+name);
}
console.log("GitHub Pages:", paths.size, "files for", base);
