import { test } from 'node:test';
import assert from 'node:assert/strict';
import { houseTargets } from '../shared/house-target.js';
test('house gain targets are 110 and 150 percent of losses', () => {
  assert.deepEqual(houseTargets(1000), { minimum: 1100, goal: 1500 });
  assert.deepEqual(houseTargets(0.1), { minimum: 0.2, goal: 0.2 });
  assert.deepEqual(houseTargets(0), { minimum: 0, goal: 0 });
});
