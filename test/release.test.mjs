import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { serializeLayouts } from '../scripts/handbook.mjs';
import { currentRelease, previousRelease, releases } from '../src/handbook-data.js';
import { chapters } from '../src/chapters.js';
import { families } from '../src/spread-families.js';
import { layouts } from '../src/layouts.js';
import { siteRoot } from '../src/paths.js';

const root = new URL('../dist/', import.meta.url);
const files = new Set(readdirSync(root, {recursive:true}).filter(f => statSync(new URL(f,root)).isFile()));
const read = f => readFileSync(new URL(f,root),'utf8');

test('Built files contain only the web release and all local resources resolve', () => {
  assert.ok(files.has('.nojekyll'));
  const scripts = new Set();
  for(const path of files){
    assert.doesNotMatch(path,/(?:^|\/)(?:p2p|engine|relay|server|node_modules|test|\.env|\.git)(?:\/|$)|\.(?:cmd|zip|exe|bat|msi|ps1|tar|mjs|toml|map)\b/i);
    if(!/\.(html|css)$/.test(path)) continue;
    const s=read(path);
    const links = path.endsWith('.css') ? s.matchAll(/url\(\s*["']?([^"')\s]+)/g) : s.matchAll(/(?:src|href)="([^"]+)"/g);
    for (const [,url] of links) {
      if(/^(?:#|https:|data:|blob:)/.test(url)) continue;
      assert.ok(url.startsWith(siteRoot),path+' '+url);
      const file = url.split(/[?#]/)[0].slice(siteRoot.length) || 'index.html';
      assert.ok(files.has(file),path+' → '+file);
      if(file.endsWith('.js')) scripts.add(file);
    }
  }
  assert.deepEqual(scripts,new Set([...files].filter(f=>f.endsWith('.js'))));
  assert.equal([...files].filter(f=>/^cards\/.+\.webp$/.test(f)).length,78);
});

test('Site copy and tab markers ship without decorative dots',()=>{
  for(const file of files) if(/\.(html|css|js)$/.test(file)){
    assert.doesNotMatch(read(file),/[\u00b7\u318d\u30fb\u2027\u2022\u25cf]|&(?:middot|bull|#0*(?:183|8226)|#x0*(?:b7|2022));/i,file);
  }
  for (const name of ['index','reader','guest']) {
    const entry = [...files].find(f=>f.startsWith('web-'+name+'-')&&f.endsWith('.js'));
    assert.ok(read(entry).includes('[선택한 방]'),name);
  }
  assert.match(read('404.html'),/<h1>페이지를 찾을 수 없습니다\.<\/h1>/);
});

test('The handbook describes the current controls, reader-only notes and departure rules',()=>{
  assert.match(chapters.reader,/매크로 삽입 → 기존 안내문/);
  assert.doesNotMatch(chapters.reader,/안내 매크로 → 기존 안내문/);
  assert.match(chapters.reader,/이전 메모 TXT.*리더만/);
  assert.match(chapters.reconnect,/직접 나가면 필드가 잠긴다.*리더만 카드와 메모를 보고 저장/);
  assert.match(chapters.reconnect,/내보내면 즉시 리딩이 종료/);
  assert.match(chapters.reconnect,/다인 리딩은 질문자가 퇴장해도 계속/);
});

test('Web release notes and layouts agree with the room rules',()=>{
  assert.equal(serializeLayouts(), readFileSync(new URL('../src/layouts.js',import.meta.url),'utf8'));
  assert.deepEqual(releases.map(r=>r.version),['2.2.0','2.1.0','2.0.4','2.0.3','2.0.2','2.0.1','2.0.0']);
  assert.match(Object.values(currentRelease.sections).flat().join(' '),/채팅 통합.*대화 유지.*비공개 채팅/);
  assert.match(Object.values(previousRelease.sections).flat().join(' '),/내 배열.*자유 배열.*카드 위치 유지/);
  const changes=Object.values(releases.find(r=>r.version==="2.0.4").sections).flat().join(' ');
  for(const item of ['게스트 정원','입장, 퇴장, 재접속','읽지 않은 메모','카드 간격','보조 카드'])assert.ok(changes.includes(item));
  const fixes=Object.values(releases.find(r=>r.version==="2.0.3").sections).flat().join(' ');
  assert.match(fixes,/방이 종료/);
  assert.match(fixes,/이전 메모 TXT/);
  assert.match(fixes,/한 장 뽑기/);
  const previous=Object.values(releases.find(r=>r.version==='2.0.2').sections).flat().join(' ');
  assert.match(previous,/필드 잠금/);
  assert.match(previous,/모바일.*메모창/);
  const reconnect=Object.values(releases.find(r=>r.version==='2.0.1').sections).flat().join(' ');
  assert.match(reconnect,/재접속/);
  assert.match(reconnect,/태블릿/);
  const copy=Object.values(releases.find(r=>r.version==='2.0.0').sections).flat().join(' ');
  assert.ok(copy.includes(families.length+'종'));
  assert.ok(copy.includes(layouts.length+'가지'));
  const majors=layouts.filter(s=>s.majorOnly);
  assert.deepEqual(majors.map(s=>s.slots.length).sort(),[3,5,8]);
  for(const s of majors) assert.ok(copy.includes(s.name));
  for(const name of ['reader','guest']) assert.match(read(name+'.html'),/id="deck-total"/);
});

test('Old links never replay credentials or direct visitors to downloads',()=>{
  for (const page of ['install','table']) assert.ok(read(page+'.html').includes('url='+siteRoot+'"'));
  for (const page of ['join','pilot','remote','connect']){
    const html=read(page+'.html');
    assert.match(html,/새 초대 링크/);
    assert.doesNotMatch(html,/<script|location\.|\.zip|\.cmd/i);
  }
});
