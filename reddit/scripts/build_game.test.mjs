import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageProblems } from './build_game.mjs';

test('a vite page with its script as a file passes', () => {
  assert.deepEqual(pageProblems('<script type="module" crossorigin src="./assets/index-x.js"></script><link rel="stylesheet" href="./assets/a.css">'), []);
});

test('inline scripts and outside loads are caught', () => {
  assert.deepEqual(pageProblems('<script>alert(1)</script><script src="https://x.com/a.js"></script>'), ['inline script', 'outside load', 'no script file']);
});
