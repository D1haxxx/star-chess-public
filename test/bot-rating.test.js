import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botRating } from '../shared/bot-rating.js';
import { rankName } from '../shared/rank.js';

test('computer matching moves up after ten Elo above a hundred', () => {
  for (const [rating, expected] of [[100,100],[110,100],[111,200],[201,200],[210,200],[211,300],[249,300],[250,300],[310,300],[311,400],[1910,1900],[1911,2000],[2011,2000],[3200,2000],[0,100]]) {
    assert.equal(botRating(rating), expected);
  }
});

test('Chessbuck title thresholds', () => {
  assert.equal(rankName(2199), 'King');
  assert.equal(rankName(2200), 'Candidate Master');
  assert.equal(rankName(2300), 'FIDE Master');
  assert.equal(rankName(2400), 'International Master');
  assert.equal(rankName(2500), 'Grandmaster');
});
