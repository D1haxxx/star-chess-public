import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Arena } from '../server/arena.js';

test('only online players still waiting after ten seconds receive computer fallback', () => {
  const sent = [];
  const arena = Object.assign(Object.create(Arena.prototype), {
    now: () => 20_000, beaten: 20_000, rematches: new Map(), games: new Map(), offers: new Map(),
    queue: [
      { id: 'ready', tc: '3+0', since: 10_000 },
      { id: 'waiting', tc: '1+0', since: 10_001 },
      { id: 'offline', tc: '5+0', since: 9_000 },
    ],
    isOnline: (id) => id !== 'offline',
    send: (id, message) => sent.push([id, message]),
  });
  arena.tick();
  assert.deepEqual(sent, [['ready', { type: 'computer_fallback', tc: '3+0' }]]);
  assert.deepEqual(arena.queue.map((q) => q.id), ['waiting', 'offline']);
});
