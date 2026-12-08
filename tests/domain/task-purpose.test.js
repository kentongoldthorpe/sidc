// D126: a unit's task and purpose, as one line at the head of its notes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { taskPurposeOf, withTaskPurpose, taskPurposeLine } from '../../src/domain/task-purpose.js';

describe('task and purpose in a unit\'s notes', () => {
  it('reads the line a placed threat model writes, and either half alone', () => {
    assert.deepEqual(taskPurposeOf('Task: Block AA1. Purpose: Allow the main body to withdraw.\nSeen at 0600.'), { task: 'Block AA1', purpose: 'Allow the main body to withdraw' });
    assert.deepEqual(taskPurposeOf('Task: Fix.'), { task: 'Fix', purpose: '' });
    assert.deepEqual(taskPurposeOf('Purpose: Protect the flank.'), { task: '', purpose: 'Protect the flank' });
    assert.deepEqual(taskPurposeOf('Task: Seize OBJ A. Hold it. Purpose: Open RTE 1.'), { task: 'Seize OBJ A. Hold it', purpose: 'Open RTE 1' });
  });
  it('finds none in other notes, or no notes', () => {
    assert.deepEqual(taskPurposeOf('Seen at 0600.'), { task: '', purpose: '' });
    assert.deepEqual(taskPurposeOf(undefined), { task: '', purpose: '' });
  });
  it('sets the line first, replaces the one there, keeps the rest, and takes it out when emptied', () => {
    assert.equal(withTaskPurpose('', { task: 'Block AA1', purpose: 'Deny the crossing.' }), 'Task: Block AA1. Purpose: Deny the crossing.');
    assert.equal(withTaskPurpose('Seen at 0600.', { task: 'Fix' }), 'Task: Fix.\nSeen at 0600.');
    assert.equal(withTaskPurpose('Task: Fix.\nSeen at 0600.', { task: 'Block', purpose: 'x' }), 'Task: Block. Purpose: x.\nSeen at 0600.');
    assert.equal(withTaskPurpose('Task: Fix.\nSeen at 0600.', {}), 'Seen at 0600.');
    assert.equal(taskPurposeLine({ task: '  two   spaces ' }), 'Task: two spaces.');
  });
  it('reads back what it wrote', () => {
    const tp = { task: 'Disrupt the lead battalion', purpose: 'Buy time for the reserve' };
    assert.deepEqual(taskPurposeOf(withTaskPurpose('note', tp)), tp);
  });
});
