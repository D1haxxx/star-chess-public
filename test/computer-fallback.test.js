import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Arena } from '../server/arena.js';
import { Store } from '../server/store.js';
import { finish } from '../shared/game.js';

test('only online players waiting ten seconds start a house game', () => {
  const started = [];
  const arena = Object.assign(Object.create(Arena.prototype), {
    now: () => 20_000, beaten: 20_000, byPlayer: new Map(), rematches: new Map(), games: new Map(), offers: new Map(),
    queue: [{ id: 'ready', tc: '3+0', since: 10_000 }, { id: 'waiting', tc: '1+0', since: 10_001 }, { id: 'offline', tc: '5+0', since: 9_000 }],
    store: { player: () => ({ rating: 1200 }), housePlayer: () => {} },
    isOnline: (id) => id !== 'offline',
    start: (...args) => started.push(args),
  });
  arena.tick();
  assert.equal(started.length, 1);
  assert.equal(started[0][0], 'ready');
  assert.match(started[0][1], /^house:/);
  assert.deepEqual(arena.queue.map((q) => q.id), ['waiting', 'offline']);
});

test('house settlement records net once and declines draw offers', () => {
  const store = new Store();
  const player = store.byToken(null, 'Player').player;
  const bot = 'house:test';
  store.housePlayer(bot, 1200);
  const sent = [];
  const arena = new Arena(store, (id, msg) => sent.push([id, msg]), { cutPercent: 5, minCut: 0.5 });
  arena.start(player.id, bot, '5+0', 2, player.id, { house: bot });
  const g = arena.activeGame(player.id);
  arena.draw(player.id, g.id, true);
  assert.equal(sent.at(-1)[1].type, 'house_draw_declined');
  g.game.reserved = { w: 4, b: 4 };
  finish(g.game, 'b', 'resignation', Date.now());
  arena.settle(g);
  assert.equal(store.player(player.id).crystals, player.crystals - 1);
  assert.equal(store.ownerStats().house.net, 1);
  assert.equal(store.player(player.id).losses, 1);
  arena.settle(g);
  assert.equal(store.ownerStats().house.games, 1);
  store.close();
});
