import assert from 'node:assert/strict';
import test from 'node:test';
import {boardHistory} from '../public/board-editing.js';
import {boardPaperColors,instantiateTemplate,validBoardColor} from '../public/board-library.js';
import {copyBoardItems,readBoardItems} from '../public/board-clipboard.js';

test('section fills survive undo, redo and copying a grouped section with its notes', () => {
  const palette = boardPaperColors.map(([, color]) => color);
  assert.equal(new Set(palette).size, 8);
  assert.ok(palette.every(validBoardColor));
  const groupId = crypto.randomUUID();
  const section = {id:1,type:'section',x:34,y:51,groupId};
  const note = {id:2,type:'note',x:51,y:102,sectionId:1,paper:'#ffedaa',groupId};
  const colored = {...section,paper:'#bdeee9'};
  const history = boardHistory();
  history.reset('board', [section,note]);
  history.record('board', [colored,note]);
  assert.deepEqual(history.undo('board'), [section,note]);
  assert.deepEqual(history.redo('board'), [colored,note]);
  for (const fill of [...palette,'#a1B2c3',undefined]) {
    const item = fill ? {...section,paper:fill} : section;
    const text = copyBoardItems({id:'source',items:[item,note]}, [section.id]);
    const copied = readBoardItems(text);
    let id = 10;
    const [newSection,newNote] = instantiateTemplate(copied.items, {x:17,y:34}, () => ++id);
    assert.equal(newSection.paper,fill);
    assert.equal(newNote.paper,note.paper);
    assert.equal(newNote.sectionId,newSection.id);
    assert.equal(newNote.groupId,newSection.groupId);
    assert.notEqual(newSection.groupId,groupId);
  }
  for (const paper of ['#fff', '#ffedaa33', 'transparent', ['#ffedaa'], null]) {
    assert.equal(readBoardItems(copyBoardItems({id:'source',items:[{...section,paper}]}, [section.id])),undefined);
  }
});

test('board undo and redo restore complete revisions and group uninterrupted text input', () => {
  const history = boardHistory();
  const note = {id:1, type:'note', text:''};
  const cell = {};
  history.reset('board', []);
  history.record('board', [note]);
  history.record('board', [{...note, text:'a'}], cell);
  const typed = [{...note, text:'abc'}];
  history.record('board', typed, cell);
  history.endEdit('board');
  const connected = [{...typed[0], links:[{from:'e', to:'w', target:2}]}, {id:2, type:'shape'}];
  history.record('board', connected);

  assert.deepEqual(history.undo('board'), typed);
  assert.deepEqual(history.undo('board'), [note]);
  assert.deepEqual(history.undo('board'), []);
  assert.equal(history.undo('board'), undefined);
  assert.deepEqual(history.redo('board'), [note]);
  const restored = history.redo('board');
  history.record('board', restored); // Saving a restored revision preserves the next redo.
  assert.deepEqual(restored, typed);
  assert.deepEqual(history.redo('board'), connected);
  assert.equal(history.redo('board'), undefined);
  assert.deepEqual(history.undo('board'), typed);
});

test('new edits clear only the current board redo history and respect the undo limit', () => {
  const history = boardHistory(2);
  for (const id of ['first', 'second']) {
    history.reset(id, []);
    for (const value of [1, 2, 3]) history.record(id, [value]);
    assert.deepEqual(history.undo(id), [2]);
    assert.deepEqual(history.undo(id), [1]);
    assert.equal(history.undo(id), undefined);
  }
  history.record('first', [4]);
  assert.equal(history.redo('first'), undefined);
  assert.deepEqual(history.undo('first'), [1]);
  assert.deepEqual(history.redo('second'), [2]);
  history.reset('second', [5]);
  assert.equal(history.redo('second'), undefined);
  history.forget('first');
  assert.equal(history.redo('first'), undefined);
});
