import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveCost, starsOf } from '../shared/game.js';

test('new games cost five play cents per turn', () => {
  const game = createGame('3+0');
  for (let i = 0; i < 20; i++) {
    assert.equal(starsOf(moveCost(game)), 0.5);
    game.moves.push({});
  }
});

test('saved games without the flat flag retain their original costs', () => {
  assert.equal(moveCost({ moves: [{}, {}], step: 2 }), 6);
});
