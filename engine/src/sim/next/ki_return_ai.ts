/**
 * Lane KI: who does what on a return (`ki_return.ts`). The cover men stay in their lanes, squeeze them as the ball
 * gets near, then run it down on the engine's pursuit angle; the last man stays back. Blockers get between their man
 * and the ball and hold the engine's own blocks, then take the next one. The runner is the engine's (`heuristicAfterCatch`).
 */
import type { AfterCatchPolicy } from '../../policies/afterCatch';
import { heuristicAfterCatch } from '../../policies/afterCatch';
import type { DefensePolicy } from '../../policies/defensePolicy';
import * as det from '../../math/det';
import { diskParams } from '../diskParams';
import { pursuitPoint } from '../pursuit';
import { compareIds, diskOf, type Stone } from '../state';
import type { SteerCommand } from '../steering';

export const kiReturnCover: DefensePolicy = {
  commands(state, config) {
    const C = config.next.ki.returns.cover;
    const commands: Record<string, SteerCommand> = {};
    const ball = state.yac ? diskOf(state.disks, state.yac.carrierId) : undefined;
    if (ball) {
      const cover = state.disks.filter((d) => d.side === 'defense');
      // The last man: the deepest lined up.
      let back: Stone | undefined;
      for (const d of cover) if (!back || d.home.y > back.home.y) back = d;
      for (const d of cover) {
        const speed = diskParams(config, d).maxSpeed * C.speedShare;
        const ahead = d.pos.y - ball.pos.y;
        const gap = det.hypot(d.pos.x - ball.pos.x, ahead);
        const holding = d === back ? ahead > C.safetyBreakYds : gap > C.convergeYds && ahead > 0;
        let point;
        if (!holding) point = pursuitPoint(d.pos, ball.pos, ball.vel, speed, config, true);
        else if (d === back) point = { x: ball.pos.x, y: ball.pos.y + C.safetyDepthYds };
        else {
          const near = Math.max(0, Math.min(1, 1 - (gap - C.convergeYds) / C.squeezeYds));
          const x = d.home.x + (ball.pos.x - d.home.x) * C.squeezeShare * near;
          // Down his lane, level with the ball at the least.
          point = { x, y: Math.max(ball.pos.y, d.pos.y - C.convergeYds) };
        }
        commands[d.id] = { type: 'seek', point, speed, arrive: false };
      }
    }
    return { commands, memory: state.defense };
  },
};

export const kiReturnBlockers: AfterCatchPolicy = {
  commands(state, config) {
    const out = heuristicAfterCatch.commands(state, config);
    const yac = state.yac;
    const ball = yac ? diskOf(state.disks, yac.carrierId) : undefined;
    if (!ball) return out;
    const B = config.next.ki.returns.block;
    const free: Stone[] = [];
    const men: { d: Stone; gap: number }[] = [];
    for (const d of state.disks) {
      if (d.id === ball.id) continue;
      if (d.side === 'offense') {
        if (!d.block) free.push(d);
        else {
          // Stay on him.
          const held = diskOf(state.disks, d.block.withId);
          if (held) out[d.id] = { type: 'seek', point: held.pos, speed: diskParams(config, d).maxSpeed, arrive: false };
        }
      } else if (!d.block && !(d.shedUntilMs !== null && d.shedUntilMs > state.timeMs) && d.pos.y > ball.pos.y - B.behindYds) {
        men.push({ d, gap: det.hypot(d.pos.x - ball.pos.x, d.pos.y - ball.pos.y) });
      }
    }
    // The nearest threat to the ball gets first pick of the blockers: whoever can get in his way soonest.
    men.sort((a, b) => a.gap - b.gap || compareIds(a.d.id, b.d.id));
    for (const { d, gap } of men) {
      if (free.length === 0) break;
      const ux = gap === 0 ? 0 : (ball.pos.x - d.pos.x) / gap, uy = gap === 0 ? -1 : (ball.pos.y - d.pos.y) / gap;
      const lead = Math.min(B.leadYds, gap);
      // Where to meet him: on his way to the ball, led by the time it takes to get there, and no further out than the cushion.
      const spot = (b: Stone): { x: number; y: number } => {
        const speed = diskParams(config, b).maxSpeed;
        const p = pursuitPoint(b.pos, d.pos, d.vel, speed, config);
        return { x: p.x + ux * lead, y: Math.max(ball.pos.y + B.minAheadYds, Math.min(p.y + uy * lead, ball.pos.y + B.cushionYds)) };
      };
      let pick = 0, best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < free.length; i++) {
        const b = free[i]!;
        const s = spot(b);
        const cost = det.hypot(b.pos.x - s.x, b.pos.y - s.y);
        if (cost < best) {
          best = cost;
          pick = i;
        }
      }
      const b = free.splice(pick, 1)[0]!;
      const speed = diskParams(config, b).maxSpeed;
      const s = spot(b);
      // Close, or his man nearly on the runner: straight at him. Else to the spot, slowing onto it to wait while the runner is well behind.
      const close = det.hypot(b.pos.x - d.pos.x, b.pos.y - d.pos.y) <= B.leadYds * 2 || d.pos.y - ball.pos.y < B.minAheadYds;
      out[b.id] = close
        ? { type: 'seek', point: pursuitPoint(b.pos, d.pos, d.vel, speed, config), speed, arrive: false }
        : { type: 'seek', point: s, speed, arrive: b.pos.y - ball.pos.y > B.cushionYds };
    }
    // Nobody left to take: out in front of him.
    free.forEach((b, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const x = ball.pos.x + Math.ceil((i + 1) / 2) * side * B.escortSpreadYds;
      out[b.id] = { type: 'seek', point: { x, y: ball.pos.y + B.escortAheadYds }, speed: diskParams(config, b).maxSpeed, arrive: false };
    });
    return out;
  },
};
