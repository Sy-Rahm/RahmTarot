import test from "node:test";
import assert from "node:assert/strict";
import { readingText, exportReading } from "../src/export-reading.js";

const room = {active:{question:"앞으로의 흐름",nickname:"별",roundId:"12345678-abcd"},reader:{nickname:"시람"}};
const board = {
  spread:"example", spreads:[{id:"example",name:"세 장 관계"}], revision:12,
  participants:[{nickname:"별"},{nickname:"달"}],
  cards:[
    {number:3, parent:1, name:"태양", faceUp:true, note:"보조 풀이", drawnBy:{nickname:"별"}},
    {number:2, slot:0, name:"별", faceUp:true, reversed:true, note:"두 번째 해석",drawnBy:{nickname:"달"}},
    {number:1, slot:2, name:"컵 킹", faceUp:true, note:"첫 해석\n두 번째 줄",drawnBy:{nickname:"별"}},
    {number:4, slot:null, name:"가려진 이름", faceUp:false, note:"자유 카드 풀이"}
  ],
  slots:[{name:"나",note:"내 입장"},{name:"두 사람의 관계",note:"종합 정리\r\n관계의 흐름"},{name:"상대",note:"상대 입장"}]
};

test("TXT groups card interpretations with clarifiers and prints each position once in a second block", () => {
  const text = readingText(room,board);
  const [metadata,cards,slots,...more] = text.split(/\[(?:카드|자리) 메모\]/);
  assert.deepEqual(more,[]);
  assert.match(metadata,/앞으로의 흐름.*\[리더\] 시람.*\[참여 게스트\] 별, 달.*세 장 관계/s);
  assert.match(cards,/#1 \[상대\] 컵 킹.*첫 해석\r\n  두 번째 줄.*보조 #3.*보조 풀이.*#2 \[나\] 별 \(역방향\).*\[뽑은 사람\] 달.*두 번째 해석.*뒷면 카드.*자유 카드 풀이/s);
  assert.doesNotMatch(cards,/내 입장|종합 정리|상대 입장|가려진 이름/);
  assert.match(slots,/1번 자리 나 \(#2\).*내 입장.*2번 자리 두 사람의 관계.*종합 정리\r\n  관계의 흐름.*3번 자리 상대 \(#1\).*상대 입장/s);
  assert.doesNotMatch(slots,/해석|풀이/);
  assert.equal(text.match(/종합 정리/g).length,1);
  assert.doesNotMatch(text,/\r\r|(?<!\r)\n/);
});

test("TXT is downloadable without cards, preserves empty-slot notes and has a UTF-8 BOM", async () => {
  const files = await exportReading(room,{...board,cards:[]},()=>assert.fail("no canvas"));
  assert.equal(files.length,1);
  assert.equal(files[0].filename,"타로-12345678-12.txt");
  assert.deepEqual([...new Uint8Array(await files[0].blob.arrayBuffer()).slice(0,3)],[239,187,191]);
  assert.match(await files[0].blob.text(),/\[카드 메모\].*펼친 카드가 없습니다.*\[자리 메모\].*종합 정리/s);
  assert.match(readingText(room,{...board,slots:[]}),/\[자리 메모\].*저장된 자리 메모가 없습니다/s);
});

test("an unavailable image cannot take down the independent TXT export",async()=>{
  const fail=new Error("unavailable image");
  let reported;
  const result=await exportReading(room,board,()=>{throw fail;},err=>{reported=err;});
  assert.equal(reported,fail);
  assert.equal(result.length,1);
  assert.equal(await result[0].blob.text(),readingText(room,board));
});

test("a redacted question is distinct from a reader preparing cards",async()=>{
  const hidden={...room,active:{...room.active,readerOnly:false,question:""}};
  const free={...board,spread:null,cards:[]};
  const [file]=await exportReading(hidden,free);
  assert.equal(file.label,"메모 TXT");
  const text=await file.blob.text();
  assert.match(text,/^질문 비공개\r\n/);
  assert.match(text,/\[스프레드\] 자유 배열/);
  assert.doesNotMatch(text,/리더 사전 배치|앞으로의 흐름/);
  const setup={...room,active:{...hidden.active,readerOnly:true,nickname:null}};
  assert.match(readingText(setup,free),/^리더 사전 배치\r\n/);
  assert.match(readingText(room,free),/^앞으로의 흐름\r\n/);
});
