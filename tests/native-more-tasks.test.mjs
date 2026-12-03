import assert from 'node:assert/strict';
import test from 'node:test';
import {assignedScrumTasks} from '../dawamkom-native/src/scrum-tasks.mjs';

const note = (id, assigneeId, sectionId = 1) => ({id, type:'note', sectionId, text:'Task ' + id,
  flowTask:{assigneeId, due:'2026-12-10'}});
const board = {id:'alpha', name:'Project', space:'workflow', access:'view', items:[
  {id:1,type:'section',text:'Ready'}, {id:2,type:'section',text:'مكتمل'},
  note(3,'me'), note(4,'colleague'), note(5,''), note(6,'me',2), {id:7,type:'note',text:'Unassigned sticky'},
  {id:8,type:'table',flowTask:{assigneeId:'me'}},
]};
const payload = {ok:true, actor:{id:'me'}, boards:[
  board, {...board,id:'unrelated',space:'boards'}, {...board,id:'revoked',access:'none'},
  {...board,id:'beta',items:[note(3,'me',99)],access:'edit'},
], assignedTasks:[{name:'Follow-up ticket'}]};

test('native Tasks shows only employee-assigned notes in accessible Task Flow projects, with their actual stage and due date', () => {
  const rows = assignedScrumTasks(payload,'me');
  assert.deepEqual(rows.map(row => row.title),['Task 3','Task 6','Task 3']);
  assert.deepEqual(rows.map(row => row.stage),['Ready','مكتمل',undefined]);
  assert.equal(rows[0].due,'2026-12-10');
  assert.equal(new Set(rows.map(row=>row.key)).size,3);
  assert.deepEqual(assignedScrumTasks({...payload,boards:[]},'me'),[]);
});

test('wrong identity, unavailable or malformed board payload is an error rather than an empty task list', () => {
  for (const response of [{...payload,ok:false},{...payload,actor:{id:'owner'}},{...payload,boards:null}]) {
    assert.throws(()=>assignedScrumTasks(response,'me'));
  }
  assert.throws(()=>assignedScrumTasks(payload,''));
});
