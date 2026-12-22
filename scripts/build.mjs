import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { currentRelease } from '../src/handbook-data.js';
import { siteRoot } from '../src/paths.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFile(root + path, 'utf8');
const output = (name, body) => writeFile(root + 'dist/' + name, body);
const { version } = JSON.parse(await read('package.json'));
if (currentRelease.version !== version) throw Error('Version mismatch between package and release notes');
const endpoint = 'wss://rahmtarot-relay-pilot.homucz.workers.dev';
const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src " + endpoint;
const licenses = await Promise.all(['@hpke/core','@hpke/common','@noble/hashes'].map(p => read('node_modules/' + p + '/LICENSE')));
const entries = { index: 'home', reader: 'reader', guest: 'client', atlas: 'atlas', guide: 'guide' };

await rm(root + 'dist', { recursive: true, force: true });
await mkdir(root + 'dist');
await cp(root + 'public', root + 'dist', { recursive: true });
await cp(root + 'src/styles', root + 'dist', { recursive: true });
await output('.nojekyll', '\n');
for (const [name, source] of Object.entries(entries)) {
  const guest = name === 'guest';
  const result = await build({
    absWorkingDir: root, entryPoints: ['src/' + source + '.js'], write: false, metafile: true,
    platform: 'browser', format: 'esm', target: ['chrome110', 'firefox115', 'safari17'],
    charset: 'utf8', bundle: true, minify: true, legalComments: 'inline',
    conditions: guest ? ['rahm-guest'] : [],
    define: { RELAY_BASE: JSON.stringify(endpoint), GUEST_BUILD: JSON.stringify(guest) }
  });
  // Keep reader authority, management tools and backend code out of the guest client.
  for (const path of Object.keys(result.metafile.inputs)) {
    if (path.startsWith('relay/') || (guest && /^src\/(engine\/|room\/(bridge|authority)|transport\.js|links\.js|reader\.js)/.test(path))) {
      throw Error(name + ' imports ' + path);
    }
  }
  const script = '/*\n' + licenses.join('\n') + '\n*/\n' + result.outputFiles[0].text;
  const digest = (hash, format) => createHash(hash).update(script).digest(format);
  const file = 'web-' + name + '-' + digest('sha256', 'hex').slice(0,12) + '.js';
  const html = (await read('pages/' + name + '.html'))
    .replace('{{entry}}', 'src="' + siteRoot + file + '" integrity="sha384-' + digest('sha384', 'base64') + '"')
    .replace('{{policy}}', '<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
    .replaceAll('{{version}}', version);
  if (!html.includes(file) || !html.includes(policy) || !html.includes(version) || html.includes('{{')) throw Error(name + ' template mismatch');
  if (/ADMIN_SECRET|HOST_SECRET|rahmtarot-v1|\.cmd\b|\/ops["']|RTCPeerConnection|WebTransport|리더 프로그램|응답 코드|등록된 리더|리더 등록|127\.0\.0\.1:/.test(html + script)) throw Error(name + ' includes unsupported code');
  if (guest && /room-management|start-reader|remove-guest|close-room|invite-room|\/reader["']/.test(script)) throw Error('Guest management controls');
  await output(file, script);
  await output(name + '.html', html);
}

// Keep old bookmarks useful without sending their query strings or invitation data anywhere.
const head = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>람타로 ' + version + '</title>';
const home = '<a href="' + siteRoot + '">메인 로비로</a>';
const redirect = head + '<meta http-equiv="refresh" content="0; url=' + siteRoot + '"></head><body>' + home + '</body></html>';
for (const page of ['install', 'table']) await output(page + '.html', redirect);
const notice = (heading, text) => head + '<style>body{font:16px/1.65 system-ui;max-width:32rem;margin:14vh auto;padding:1.4rem;word-break:keep-all}h1{font-size:1.4rem}a{color:inherit}html{color-scheme:light dark}</style></head><body><main><h1>' + heading + '</h1><p>' + text + '</p>' + home + '</main></body></html>';
for (const name of ['join','connect','remote','pilot']) {
  await output(name + '.html', notice('이전 버전의 초대 링크예요.', '리더에게 새 초대 링크를 받아 주세요. 새 링크를 열면 바로 입장할 수 있어요.'));
}
await output('404.html', notice('페이지를 찾을 수 없어요.', '방을 만들려면 메인 로비로 이동하세요. 이전 버전의 초대 링크는 리더에게 다시 받아 주세요.'));
console.log('람타로 ' + version + ' · dist/');
