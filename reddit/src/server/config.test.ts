import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dayIn, nearDay, postTitle} from './config.ts'

test('post title names the day', () => {
  assert.equal(postTitle('2026-12-08'), 'Breaking Football: December 8, 2026')
})

test('the day turns over at midnight Eastern, not UTC', () => {
  // 03:00 UTC on Dec 9 is still Dec 8 in New York.
  assert.equal(dayIn('America/New_York', new Date('2026-12-09T03:00:00Z')), '2026-12-08')
  assert.equal(dayIn('America/New_York', new Date('2026-12-09T05:30:00Z')), '2026-12-09')
})

test('a score is for a day near ours', () => {
  assert.equal(nearDay('2026-12-09', '2026-12-08'), true)
  assert.equal(nearDay('2026-12-10', '2026-12-08'), false)
  assert.equal(nearDay('nope', '2026-12-08'), false)
})
