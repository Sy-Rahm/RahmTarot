import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteRoot } from '../src/paths.js';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const names = new Set(await readdir(dist, {recursive:true}));
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const port = Number(process.env.PORT || 4173);
createServer(async (req,res) => {
  const path = (req.url || '').split('?')[0];
  if (path === '/' || path === siteRoot.slice(0,-1)) return res.writeHead(302,{location:siteRoot}).end();
  const file = path === siteRoot ? 'index.html' : path.slice(siteRoot.length);
  const type = types[extname(file)];
  if (!path.startsWith(siteRoot) || !type || !names.has(file)) return res.writeHead(404).end();
  try {
    const data = await readFile(dist + file);
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(data);
  } catch { res.writeHead(404).end(); }
}).listen(port,'127.0.0.1',() => console.log('http://127.0.0.1:' + port + siteRoot));
