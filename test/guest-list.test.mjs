import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guestRows } from '../public/guest-list.js';

const reader={id:'r',nickname:'리더',isReader:true};
const guests=Array.from({length:8},(_,i)=>({id:'g'+i,nickname:'손님'+i}));
const room={members:[reader,...guests],queue:[{memberId:'g5',question:'대기 중인 질문'}]};
const marked=r=>guestRows(r).filter(g=>g.reading).map(g=>g.name);

test('the guest list contains only names and reading status in admission order',()=>{
  assert.deepEqual(guestRows(room),guests.map(g=>({name:g.nickname,reading:false})));
  assert.deepEqual(guestRows({...room,members:[reader]}),[]);
  assert.deepEqual(marked({...room,active:{readerOnly:true}}),[]);
});

test('only the current recipient is marked, regardless of the pending queue',()=>{
  const live={...room,active:{memberId:'g3'}};
  assert.deepEqual(marked(live),['손님3']);
  assert.deepEqual(marked({...live,active:{memberId:'g0'}}),['손님0']);
  assert.deepEqual(marked({...live,active:null}),[]);
});

test('a group reading marks each participant once and omits departed guests',()=>{
  const live={...room,active:{memberId:'g5'},table:{participants:[guests[5],guests[2]]}};
  assert.deepEqual(marked(live),['손님2','손님5']);
  assert.deepEqual(marked({...live,members:room.members.filter(g=>g.id!=='g2')}),['손님5']);
  assert.deepEqual(marked({...live,active:{readerOnly:true}}),['손님2','손님5']);
});

test('an observer cannot see private reading markers or infer them from queue order',()=>{
  const hidden={...room,privateReading:true,active:{memberId:'g5'},table:{participants:[guests[2]]}};
  assert.deepEqual(guestRows(hidden),guestRows(room));
});
