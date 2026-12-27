import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Arena } from '../server/arena.js';
import { Store } from '../server/store.js';
import { cutOf, settlePot, createGame } from '../shared/game.js';
import { verifyInitData } from '../server/telegram.js';

function setup(path) {
  const clock = { t: 1_000_000 };
  const store = new Store(path);
  const inbox = new Map();
  const send = (id, msg) => inbox.set(id, [...(inbox.get(id) ?? []), structuredClone(msg)]);
  const arena = new Arena(store, send, { now: () => clock.t });
  const player = (rating) => {
    const { player: p } = store.byToken(null, 'P');
    if (rating) store.db.prepare('UPDATE players SET rating=? WHERE id=?').run(rating, p.id);
    return p.id;
  };
  return { clock, store, arena, inbox, player };
}

function paired(env) {
  const a = env.player();
  const b = env.player();
  env.arena.join(a, '3+2');
  env.arena.join(b, '3+2');
  const g = env.arena.activeGame(a);
  return { g, w: g.white, b: g.black };
}

const play = (env, g, moves) => {
  for (const uci of moves) {
    const ply = g.game.moves.length;
    env.arena.move(ply % 2 ? g.black : g.white, { gameId: g.id, from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4], ply });
  }
};

test('pairs only players within 100 rating points and the same time control', () => {
  const env = setup();
  const a = env.player(1200);
  const far = env.player(1301);
  const otherTc = env.player(1200);
  const near = env.player(1300);
  env.arena.join(a, '3+2');
  env.arena.join(far, '5+0');
  env.arena.join(far, '3+2');
  env.arena.join(otherTc, '5+0');
  assert.equal(env.arena.activeGame(a), undefined);
  env.arena.join(near, '3+2'); // within 100 of both; the longest waiter wins
  assert.ok(env.arena.activeGame(a));
  assert.equal(env.arena.activeGame(a), env.arena.activeGame(near));
  assert.equal(env.arena.activeGame(far), undefined);
});

test('cancel removes a player from the queue', () => {
  const env = setup();
  const a = env.player();
  env.arena.join(a, '5+0');
  env.arena.leaveQueue(a);
  env.arena.join(env.player(), '5+0');
  assert.equal(env.arena.activeGame(a), undefined);
});

test('a player cannot be matched with themselves', () => {
  const env = setup();
  const a = env.player();
  env.arena.join(a, '5+0');
  env.arena.join(a, '5+0');
  assert.equal(env.arena.activeGame(a), undefined);
});

test('server rejects illegal, out of turn and stale moves', () => {
  const env = setup();
  const { g, w, b } = paired(env);
  env.arena.move(b, { gameId: g.id, from: 'e7', to: 'e5', ply: 0 });
  env.arena.move(w, { gameId: g.id, from: 'e2', to: 'e5', ply: 0 });
  env.arena.move(w, { gameId: g.id, from: 'e2', to: 'e4', ply: 3 });
  assert.equal(g.game.moves.length, 0);
});

test('every half-move goes into the pot and the winner takes it', () => {
  const env = setup();
  const { g, w, b } = paired(env);
  play(env, g, ['f2f3', 'e7e5', 'g2g4']);
  assert.deepEqual(g.game.reserved, { w: 1 + 3, b: 2 }); // quarter stars
  assert.equal(env.store.player(w).crystals, 100); // balances change only at the end
  play(env, g, ['d8h4']);
  assert.deepEqual(g.game.result, { winner: 'b', reason: 'checkmate' });
  assert.equal(env.store.player(w).crystals, 99);
  assert.equal(env.store.player(b).crystals, 101);
  assert.equal(env.store.player(w).rating, 1184);
  assert.equal(env.store.player(b).rating, 1216);
  assert.equal(env.arena.activeGame(w), undefined);
});

test('pot: the winner takes it less the cut, a draw returns stakes less the cut', () => {
  const end = (result) => Object.assign(createGame(), { result });
  const stakes = { w: 400, b: 440 }; // 100 and 110 stars
  assert.deepEqual(settlePot(end({ winner: 'w', reason: 'checkmate' }), stakes, 5), { pot: 210, cut: 11, delta: { w: 99, b: -110 } });
  assert.deepEqual(settlePot(end({ winner: null, reason: 'agreement' }), stakes, 5), { pot: 210, cut: 11, delta: { w: -5, b: -6 } });
  assert.deepEqual(settlePot(end({ winner: null, reason: 'aborted' }), stakes, 5), { pot: 210, cut: 0, delta: { w: 0, b: 0 } });
});

test('winning never costs stars and nobody pays more than they put in', () => {
  const won = Object.assign(createGame(), { result: { winner: 'w', reason: 'resignation' } });
  for (let w = 0; w <= 60; w++) {
    for (let b = 0; b <= 60; b++) {
      const { delta, cut, pot } = settlePot(won, { w, b }, 5);
      assert.ok(delta.w >= 0 && -delta.b <= b / 4 && cut >= 0 && cut <= pot, `${w} ${b}`);
      assert.equal(delta.w + delta.b + cut, 0);
    }
  }
});

// A pair where one side has exactly `stars`, both having moved once.
function shortTable(stars) {
  const env = setup();
  const { g, w, b } = paired(env);
  play(env, g, ['e2e4', 'e7e5']);
  const set = (id, n) => env.store.db.prepare('UPDATE players SET crystals=? WHERE id=?').run(n, id);
  set(w, stars);
  return { env, g, w, b, set };
}

test('running out opens a one-minute top up with the clock stopped', () => {
  const { env, g, w } = shortTable(1);
  env.clock.t += 5_000;
  play(env, g, ['g1f3', 'b8c6']); // White puts in 1.00; the next move needs 2.25 in all
  assert.equal(g.game.short.color, 'w');
  assert.equal(g.game.short.paused, true);
  const left = g.game.clocks.w;
  env.clock.t += 40_000;
  env.arena.tick();
  play(env, g, ['f1c4']);
  assert.equal(g.game.moves.length, 4); // no moving while short
  env.arena.topup(w, 100);
  assert.equal(g.game.short, null);
  assert.equal(g.game.clocks.w, left);
  play(env, g, ['f1c4']);
  assert.equal(g.game.moves.length, 5);
});

test('no top up within the minute loses the game, and only what you have', () => {
  const { env, g, w, b } = shortTable(1);
  play(env, g, ['g1f3', 'b8c6']);
  env.clock.t += 60_000;
  env.arena.tick();
  assert.deepEqual(g.game.result, { winner: 'b', reason: 'out of stars' });
  assert.equal(env.store.player(w).crystals, 0);
  assert.ok(env.store.player(b).crystals >= 100);
});

test('the opponent is only told they are waiting', () => {
  const { env, g, w, b } = shortTable(1);
  play(env, g, ['g1f3', 'b8c6']);
  const seen = (id) => env.arena.snapshot(g, id).game;
  assert.equal(seen(w).short.color, 'w');
  assert.deepEqual(seen(b).short, { waiting: true });
  assert.equal(seen(b).pauses, undefined);
  assert.ok(env.inbox.get(b).every((m) => !JSON.stringify(m).includes('until')));
  env.clock.t += 60_000;
  env.arena.tick();
  const last = env.inbox.get(b).findLast((m) => m.type === 'game');
  assert.equal(last.game.result.reason, 'forfeit');
  assert.ok(env.inbox.get(b).filter((m) => m.type === 'profile').every((m) => m.player.id === b));
});

test('the clock only stops three times a game', () => {
  const { env, g, w, set } = shortTable(1);
  g.game.pauses = { w: 3, b: 0 };
  play(env, g, ['g1f3', 'b8c6']);
  assert.equal(g.game.short.paused, false);
  const before = g.game.turnStartedAt;
  assert.ok(before != null);
  env.clock.t += 10_000;
  set(w, 100);
  env.arena.topup(w, 100);
  assert.equal(g.game.turnStartedAt, before);
});

test('starting an online match needs one star', () => {
  const sent = [];
  const store = new Store();
  const arena = new Arena(store, (id, m) => sent.push(m), { cutPercent: 5 });
  const broke = store.byToken(null, 'A').player.id;
  store.addCrystals(broke, -100);
  arena.join(broke, '5+0');
  assert.equal(sent.at(-1).code, 'need_star');
});

test('demo cash out: whole numbers only, never more than you have, never mid-game', () => {
  const env = setup();
  const a = env.player();
  const last = () => env.inbox.get(a).at(-1);
  for (const amount of [0, -5, 1.5, 101, '5']) {
    env.arena.cashout(a, amount);
    assert.equal(last().code, 'cashout_amount');
  }
  env.arena.cashout(a, 40);
  assert.equal(last().entry.ref, 'DEMO-1001');
  assert.equal(env.store.player(a).crystals, 60);
  assert.equal(env.store.player(a).cashed, 40);
  assert.equal(env.store.cashouts(a)[0].ref, 'DEMO-1001');
  const { g, w } = paired(env);
  env.arena.cashout(w, 1);
  assert.equal(env.inbox.get(w).at(-1).code, 'cashout_in_game');
  assert.equal(env.arena.activeGame(w), g);
});

test('clock starts after both first moves, adds increment and flags', () => {
  const env = setup();
  const { g, w, b } = paired(env);
  play(env, g, ['e2e4']);
  env.clock.t += 10_000;
  play(env, g, ['e7e5']);
  assert.equal(g.game.clocks.b, 180_000); // first moves are untimed
  env.clock.t += 5_000;
  play(env, g, ['g1f3']);
  assert.equal(g.game.clocks.w, 180_000 - 5_000 + 2_000);
  env.clock.t += 200_000;
  env.arena.tick();
  assert.deepEqual(g.game.result, { winner: 'w', reason: 'timeout' });
  assert.equal(env.store.player(w).crystals + env.store.player(b).crystals, 200); // no cut set here
});

test('a game with no first move is aborted without rating change', () => {
  const env = setup();
  const { g, w } = paired(env);
  env.clock.t += 31_000;
  env.arena.tick();
  assert.equal(g.game.result.reason, 'aborted');
  assert.equal(env.store.player(w).rating, 1200);
});

test('draw by agreement needs both players', () => {
  const env = setup();
  const { g, w, b } = paired(env);
  play(env, g, ['e2e4', 'e7e5']);
  env.arena.draw(w, g.id, true);
  assert.equal(g.game.result, null);
  env.arena.draw(w, g.id, true);
  assert.equal(g.game.result, null);
  env.arena.draw(b, g.id, true);
  assert.equal(g.game.result.reason, 'agreement');
});

test('an unfinished game survives a server restart and settles once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sc-'));
  const path = join(dir, 'db');
  const env = setup(path);
  const { g, w, b } = paired(env);
  play(env, g, ['e2e4', 'e7e5', 'g1f3']);
  env.store.close();

  const after = setup(path);
  const restored = after.arena.activeGame(w);
  assert.equal(restored.game.moves.length, 3);
  after.arena.resign(b, restored.id);
  assert.equal(after.store.player(w).crystals, 100.5); // Black had put in 0.50
  assert.equal(after.store.player(b).crystals, 99.5);
  after.arena.resign(b, restored.id);
  assert.equal(after.store.player(w).crystals, 100.5);
  assert.equal(after.store.player(w).rating, 1216);
  after.store.close();
  rmSync(dir, { recursive: true, force: true });
});

test('Telegram init data must be signed and fresh', () => {
  const token = '1:test';
  const fields = { auth_date: '1000', user: JSON.stringify({ id: 7, first_name: 'Ann' }) };
  const check = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  const data = new URLSearchParams({ ...fields, hash: createHmac('sha256', key).update(check).digest('hex') }).toString();
  assert.equal(verifyInitData(data, token, 1_500_000).id, 7);
  assert.equal(verifyInitData(data, '2:other', 1_500_000), null);
  assert.equal(verifyInitData(data.replace('Ann', 'Bob'), token, 1_500_000), null);
  assert.equal(verifyInitData(data, token, 200_000_000), null);
});

test('unlimited stars move for free and leave the balance alone', () => {
  const store = new Store();
  const arena = new Arena(store, () => {});
  const a = store.byToken(null, 'A').player.id;
  const b = store.byToken(null, 'B').player.id;
  for (const id of [a, b]) {
    store.addCrystals(id, -100);
    store.setUnlimited(id, true);
  }
  arena.join(a, '5+0');
  arena.join(b, '5+0');
  const g = arena.activeGame(a);
  arena.move(g.white, { gameId: g.id, from: 'e2', to: 'e4', ply: 0 });
  assert.equal(arena.activeGame(a).game.moves.length, 1);
  arena.resign(g.white, g.id);
  assert.equal(store.player(a).crystals, 0);
  assert.equal(store.player(b).crystals, 0);
});

test('the simulated cut reaches the owner card', () => {
  const store = new Store();
  const arena = new Arena(store, () => {}, { cutPercent: 5 });
  const a = store.byToken(null, 'A').player.id;
  const b = store.byToken(null, 'B').player.id;
  arena.join(a, '5+0');
  arena.join(b, '5+0');
  const g = arena.activeGame(a);
  ['a2a3', 'a7a6', 'b2b3', 'b7b6', 'c2c3', 'c7c6', 'd2d3', 'd7d6', 'e2e3', 'e7e6']
    .forEach((m, ply) => arena.move(ply % 2 ? g.black : g.white, { gameId: g.id, from: m.slice(0, 2), to: m.slice(2), ply }));
  arena.resign(g.black, g.id);
  assert.deepEqual(g.pot, { pot: 13.75, cut: 1, delta: { w: 6.5, b: -7.5 } });
  assert.equal(store.player(g.white).crystals, 106.5);
  assert.equal(store.player(g.black).crystals, 92.5);
  assert.deepEqual({ ...store.ownerStats() }, { matches: 1, fees: 1 });
});

test('quarter-star cut rounding', () => {
  assert.equal(cutOf(1830, 5), 23);
  assert.equal(cutOf(3280, 5), 41);
  assert.equal(cutOf(2, 5), 0);
  assert.equal(cutOf(4, 5), 1);
});
