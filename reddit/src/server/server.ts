import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit, redis} from '@devvit/web/server'
import {once} from 'node:events'
import {BoardError, type Store, board, keepBest} from './board.ts'
import {Endpoint, REDDIT, dayIn, nearDay, postTitle} from './config.ts'

async function createDailyPost(): Promise<{url: string}> {
  const post = await reddit.submitCustomPost({title: postTitle(dayIn(REDDIT.timeZone))})
  return {url: post.url}
}

export async function onReq(req: IncomingMessage, rsp: ServerResponse): Promise<void> {
  const path = req.url?.split('?')[0]
  try {
    const r = redis as unknown as Store
    const day = dayIn(REDDIT.timeZone)
    if (req.method === 'GET' && path === Endpoint.Board) {
      const asked = new URL(req.url ?? '/', 'http://x').searchParams.get('date') ?? ''
      return json(rsp, 200, await board(r, nearDay(asked, day) ? asked : day, context.username ?? null))
    }
    if (req.method !== 'POST') return json(rsp, 404, {error: 'not found'})
    switch (path) {
      case Endpoint.Score: {
        const user = context.username
        if (!user) return json(rsp, 200, {ok: false, why: 'logged out'})
        const body = (await readJson(req)) as {date?: string; spec?: string; cleared?: number}
        if (body?.spec !== 'breaking' || !nearDay(String(body.date), day)) return json(rsp, 400, {error: 'Bad score.'})
        // Filed under the player's own date: the levels come from it, so that's the board he played.
        return json(rsp, 200, {ok: true, best: await keepBest(r, String(body.date), user, Number(body.cleared))})
      }
      case Endpoint.OnMenuNewPost: {
        const post = await createDailyPost()
        return json(rsp, 200, {showToast: {text: REDDIT.menuToast, appearance: 'success'}, navigateTo: post.url})
      }
      case Endpoint.OnAppInstall:
      case Endpoint.OnDailyPost:
        await createDailyPost()
        return json(rsp, 200, {})
      default:
        return json(rsp, 404, {error: 'not found'})
    }
  } catch (err) {
    if (err instanceof BoardError) return json(rsp, 400, {error: err.message})
    console.error(`server error; ${err instanceof Error ? err.stack : err}`)
    json(rsp, 500, {error: 'Something went wrong.'})
  }
}

function json(rsp: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  rsp.writeHead(status, {'Content-Length': Buffer.byteLength(text), 'Content-Type': 'application/json'})
  rsp.end(text)
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Uint8Array[] = []
  req.on('data', c => chunks.push(c))
  await once(req, 'end')
  try {
    return JSON.parse(`${Buffer.concat(chunks)}`)
  } catch {
    throw new BoardError('Bad request.')
  }
}
