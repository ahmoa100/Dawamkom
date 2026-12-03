import assert from 'node:assert/strict';
import test from 'node:test';
import {boardHistory} from '../public/board-editing.js';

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
