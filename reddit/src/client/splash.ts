import {requestExpandedMode} from '@devvit/web/client'

const $ = (id: string) => document.getElementById(id) as HTMLElement
$('play').addEventListener('click', ev => requestExpandedMode(ev, 'game'))
$('date').textContent = new Date().toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})

type Board = {top: {user: string; score: number}[]; mine: number | null; players: number}
async function showBoard(): Promise<void> {
  const rsp = await fetch('/api/board').catch(() => undefined)
  if (!rsp?.ok) return
  const b = (await rsp.json()) as Board
  const list = $('board')
  list.replaceChildren(
    ...b.top.map((row, i) => {
      const li = document.createElement('li')
      li.textContent = `${i + 1}. u/${row.user} · level ${row.score}`
      return li
    }),
  )
  $('line').textContent = b.players
    ? `${b.players} played today${b.mine !== null ? ` · your best: ${b.mine} of 10` : ''}`
    : 'Be the first on today’s board.'
}
void showBoard()
