import { describe, expect, it } from 'vitest';
import { afterSkip, DEFAULT_TUTORIAL } from '../../src/game';

describe('tutorial Skip: this drill or all of it', () => {
  const n = DEFAULT_TUTORIAL.lessons.length;
  it('Skip this drill goes to the next lesson', () => {
    expect(afterSkip(DEFAULT_TUTORIAL, 0, 'drill')).toEqual({ go: 'lesson', i: 1 });
  });
  it('Skip this drill on the last lesson goes to the end card', () => {
    expect(afterSkip(DEFAULT_TUTORIAL, n - 1, 'drill')).toEqual({ go: 'ready' });
  });
  it('Skip the tutorial leaves it from any lesson', () => {
    for (let i = 0; i < n; i++) expect(afterSkip(DEFAULT_TUTORIAL, i, 'all')).toEqual({ go: 'menu' });
  });
});
