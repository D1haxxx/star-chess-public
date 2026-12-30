import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botRating } from '../shared/bot-rating.js';
import { rankName } from '../shared/rank.js';

test('computer matching rounds to the nearest hundred, with ties up', () => {
  for (const [rating, expected] of [[100,100],[201,200],[210,200],[249,200],[250,300],[251,300],[350,400],[3200,3000],[0,100]]) {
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
