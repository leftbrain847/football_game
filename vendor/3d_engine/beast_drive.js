// Plays a battle sim's units on a herd (src/beast_rig.js): the sim says who stands where and what it is doing ('attack', 1.3 s into a
// 2.5 s blow), this picks the act, lines the clip up so the blow lands when the sim says it does, and lets go of whoever is gone.
//
//   const drive = driveBeasts(herd, MOVES);                          // MOVES: your kit's table, below
//   drive.begin(dt);                                                  // each frame
//   for (each unit i) drive.put(i, 'elephant', side, x, y, z, heading, 'attack', actT, period, blowAt, speed);
//   drive.end();                                                      // whoever wasn't put is let go; then herd.update(dt, camera)
//
// MOVES: { elephant: { idle: 'idle', walk: 'walk', run: 'charge', attack: { act: 'attack', hit: 0.95 }, fall: 'fall' } }
//   a name          that act, at its own pace ('fall' and other one-shots start when the sim's does)
//   { act, hit }    a blow: hit is when it lands in the clip (s). `loop: true` stretches the clip to the sim's period
//   { act, hit, reload, after }   a machine that must be loaded again: `after` s into the shot it starts `reload`, and is ready for the next
// An act that isn't in the table changes nothing (a flinch, say). Pure bookkeeping: no three.js, nothing made per frame but new units.
export const BEAST_DRIVE = { alone: 5 }; // s a machine takes to load when no shot is due

export function driveBeasts(herd, moves, C = BEAST_DRIVE) {
  const by = []; let mark = 0, step = 0; const live = [];
  const at = { at: 0, seconds: undefined, again: false }, start = { side: 0, scale: 1 };
  const play = (u, act, t, seconds) => { at.at = Math.max(0, t); at.seconds = seconds; const same = u.b.action === act; if (same && seconds !== undefined) u.b.seconds = seconds; u.b.act(act, at); };
  /** Load, or stand ready if it is loaded. k: 0..1 through it. */
  const load = (u, m, k, seconds) => { u.load = k; if (k >= 1) { u.spent = false; if (u.idle) u.b.act(u.idle); } else play(u, m.reload, k * seconds, seconds); };
  const D = {
    get count() { return live.length; },
    /** The herd's own handle for unit i (null: not on the field), for anchors and `vary`. */
    of(i) { return by[i]?.b ?? null; },
    begin(dt) { mark++; step = dt; },
    put(i, kind, side, x, y, z, heading, act, t = 0, period = 1, blowAt = 0.5, speed = 0, scale = 1) {
      const M = moves[kind]; if (!M) return null; let u = by[i];
      if (u && (u.kind !== kind || u.side !== side || (u.was === 'fall' && act !== 'fall'))) { D.drop(i); u = null; } // the sim gave its place to someone new
      if (!u) { start.side = side; start.scale = scale; const b = herd.add(kind, start); if (!b) return null; u = by[i] = { i, b, kind, side, mark: 0, was: '', t: 0, turns: 0, spent: false, load: 0, reload: null, idle: typeof M.idle === 'string' ? M.idle : null }; live.push(u); }
      u.mark = mark; u.b.place(x, y, z, heading, speed);
      const m = M[act]; if (m === undefined) return u.b;
      if (act !== u.was) u.turns = 0; else if (t < u.t - 1e-6) u.turns++; u.was = act; u.t = t;
      if (typeof m === 'string') {
        if (u.spent && u.reload && act === 'idle') { load(u, u.reload, u.load + step / C.alone, C.alone); return u.b; } // nobody to shoot at: load anyway
        if (u.b.action !== m) u.b.act(m); return u.b;
      }
      const clip = m.hit + t - blowAt * period, seconds = herd.kinds[kind].kind.acts[m.act].seconds;
      if (!m.reload) { if (m.loop) play(u, m.act, (((m.hit + (t - blowAt * period) * seconds / period) % seconds) + seconds) % seconds); else if (clip >= 0 && clip < seconds) play(u, m.act, clip); else if (u.idle) u.b.act(u.idle); return u.b; }
      u.reload = m; const since = clip >= 0 ? clip : clip + period, fired = clip >= 0 || u.turns > 0, long = Math.max(0.5, period - m.after);
      if (since < m.after && fired) { play(u, m.act, since); u.spent = true; u.load = 0; } else if (u.spent) load(u, m, Math.max(u.load, Math.min(1, (since - m.after) / (long * 0.92))), long); else if (u.idle) u.b.act(u.idle);
      return u.b;
    },
    drop(i) { const u = by[i]; if (!u) return; herd.remove(u.b); by[i] = undefined; const k = live.indexOf(u); live[k] = live[live.length - 1]; live.pop(); },
    end() { for (let k = live.length - 1; k >= 0; k--) if (live[k].mark !== mark) D.drop(live[k].i); },
  };
  return D;
}
