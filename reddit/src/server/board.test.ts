import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BoardError, board, keepBest, type Store} from './board.ts'

function fake(): Store {
  const z = new Map<string, Map<string, number>>()
  const of = (k: string) => z.get(k) ?? z.set(k, new Map()).get(k)!
  return {
    async zAdd(k, ...ms) { for (const m of ms) of(k).set(m.member, m.score); return ms.length },
    async zScore(k, m) { return of(k).get(m) },
    async zCard(k) { return of(k).size },
    async zRange(k, a, b, o) {
      const rows = [...of(k)].map(([member, score]) => ({member, score})).sort((x, y) => x.score - y.score)
      if (o?.reverse) rows.reverse()
      return rows.slice(a, b + 1)
    },
  }
}

test('only a better score replaces your best', async () => {
  const r = fake()
  assert.equal(await keepBest(r, '2026-12-08', 'a', 3), 3)
  assert.equal(await keepBest(r, '2026-12-08', 'a', 1), 3)
  assert.equal(await keepBest(r, '2026-12-08', 'a', 5), 5)
})

test('the board is deepest first, with your own best', async () => {
  const r = fake()
  await keepBest(r, 'd', 'a', 2)
  await keepBest(r, 'd', 'b', 7)
  const b = await board(r, 'd', 'a')
  assert.deepEqual(b.top.map(x => x.user), ['b', 'a'])
  assert.equal(b.mine, 2)
  assert.equal(b.players, 2)
})

test('impossible scores are refused', async () => {
  const r = fake()
  await assert.rejects(keepBest(r, 'd', 'a', 11), BoardError)
  await assert.rejects(keepBest(r, 'd', 'a', 1.5), BoardError)
})
