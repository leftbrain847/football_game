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
    const R = config.next.ki.returns;
    const C = R.cover;
    const P = R[R.play?.kind ?? 'punt'].pursuit;
    const commands: Record<string, SteerCommand> = {};
    const ball = state.yac ? diskOf(state.disks, state.yac.carrierId) : undefined;
    if (ball) {
      const cover = state.disks.filter((d) => d.side === 'defense');
      // The men who stay back: the deepest lined up (the kicker), and the next if one hangs back.
      let back: Stone | undefined, hold: Stone | undefined;
      for (const d of cover) {
        if (!back || d.home.y > back.home.y) [back, hold] = [d, back];
        else if (!hold || d.home.y > hold.home.y) hold = d;
      }
      if (C.holdDepthYds <= 0) hold = undefined;
      for (const d of cover) {
        const ahead = d.pos.y - ball.pos.y;
        const gap = det.hypot(d.pos.x - ball.pos.x, ahead);
        const deep = d === back || d === hold;
        const speed = diskParams(config, d).maxSpeed * (deep || ahead <= 0 ? C.deepSpeedShare : P.speedShare);
        const depth = d === back ? C.safetyDepthYds : C.holdDepthYds;
        const holding = ahead > 0 && (deep ? gap > (d === back ? C.safetyBreakYds : C.holdBreakYds) : gap > C.convergeYds);
        let point;
        let pace = speed;
        if (!holding) {
          point = pursuitPoint(d.pos, ball.pos, ball.vel, speed, config, true);
          // In front of him: under control, so a cut doesn't lose him. Behind: flat out.
          if (ahead > 0 && gap <= P.controlYds) pace = speed * (deep ? C.safetyCloseShare : P.controlShare);
        } else if (deep) point = { x: ball.pos.x, y: ball.pos.y + depth };
        else {
          const near = Math.max(0, Math.min(1, 1 - (gap - C.convergeYds) / C.squeezeYds));
          const x = d.home.x + (ball.pos.x - d.home.x) * C.squeezeShare * near;
          // Down his lane, level with the ball at the least.
          point = { x, y: Math.max(ball.pos.y, d.pos.y - C.convergeYds) };
        }
        commands[d.id] = { type: 'seek', point, speed: pace, arrive: false };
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
    const men: { d: Stone; gap: number; past: number }[] = [];
    const wall: Stone[] = [];
    // A kickoff's wall: the men lined up closest in front of the catch, left to right.
    if (config.next.ki.returns.play?.kind === 'kickoff') {
      const front = state.disks.filter((d) => d.side === 'offense' && d.id !== ball.id).sort((a, b) => a.home.y - b.home.y || compareIds(a.id, b.id));
      wall.push(...front.slice(0, B.wall.men).sort((a, b) => a.home.x - b.home.x || compareIds(a.id, b.id)));
    }
    for (const d of state.disks) {
      if (d.id === ball.id) continue;
      if (d.side === 'offense') {
        if (d.block) {
          // Stay on him.
          const held = diskOf(state.disks, d.block.withId);
          if (held) out[d.id] = { type: 'seek', point: held.pos, speed: diskParams(config, d).maxSpeed, arrive: false };
        } else if (!wall.some((w) => w.id === d.id)) free.push(d);
      } else if (!d.block && !(d.shedUntilMs !== null && d.shedUntilMs > state.timeMs) && !(d.stunUntilMs !== null && d.stunUntilMs > state.timeMs)) {
        // Men between the ball and the goal first; then the ones chasing from behind.
        men.push({ d, gap: det.hypot(d.pos.x - ball.pos.x, d.pos.y - ball.pos.y), past: d.pos.y < ball.pos.y - B.behindYds ? 1 : 0 });
      }
    }
    const taken = new Set<string>();
    const toward = (b: Stone, d: Stone): SteerCommand => {
      const speed = diskParams(config, b).maxSpeed;
      return { type: 'seek', point: pursuitPoint(b.pos, d.pos, d.vel, speed, config), speed, arrive: false };
    };
    // The wall holds its shape ahead of him until a man comes to its spot.
    wall.forEach((b, i) => {
      if (b.block) return;
      const spot = { x: ball.pos.x + (i - (wall.length - 1) / 2) * B.wall.spacingYds, y: ball.pos.y + B.wall.aheadYds };
      let pick: Stone | undefined, best = B.wall.takeYds;
      for (const { d, past } of men) {
        if (past || taken.has(d.id)) continue;
        const dist = det.hypot(d.pos.x - spot.x, d.pos.y - spot.y);
        if (dist < best) {
          best = dist;
          pick = d;
        }
      }
      if (pick) {
        taken.add(pick.id);
        out[b.id] = toward(b, pick);
      } else if (det.hypot(b.pos.x - spot.x, b.pos.y - spot.y) <= 1) out[b.id] = { type: 'seek', point: { x: b.pos.x, y: b.pos.y + B.leadYds }, speed: B.setSpeed, arrive: false };
      else out[b.id] = { type: 'seek', point: spot, speed: diskParams(config, b).maxSpeed, arrive: true };
    });
    // The nearest threat to the ball gets first pick of the blockers: whoever can get in his way soonest.
    men.sort((a, b) => a.past - b.past || a.gap - b.gap || compareIds(a.d.id, b.d.id));
    for (const { d, gap, past } of men) {
      if (free.length === 0) break;
      // Passed by the runner, he can only be hit in the back: leave him.
      if (taken.has(d.id) || (past && B.noneInTheBack)) continue;
      const ux = gap === 0 ? 0 : (ball.pos.x - d.pos.x) / gap, uy = gap === 0 ? -1 : (ball.pos.y - d.pos.y) / gap;
      const lead = Math.min(B.leadYds, gap);
      // Where to meet him: on his way to the ball, led by the time it takes to get there, and no further out than the cushion.
      const spot = (b: Stone): { x: number; y: number } => {
        // Still far off: stay across from him and let him come.
        if (gap > B.readYds) return { x: d.pos.x, y: ball.pos.y + B.cushionYds };
        const speed = diskParams(config, b).maxSpeed;
        const p = pursuitPoint(b.pos, d.pos, d.vel, speed, config);
        return { x: p.x + ux * lead, y: Math.max(ball.pos.y + B.minAheadYds, Math.min(p.y + uy * lead, ball.pos.y + B.cushionYds)) };
      };
      let pick = -1, best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < free.length; i++) {
        const b = free[i]!;
        // A chaser is for a man the runner has left behind too: he can't run back up past the ball in time to do more.
        if (past && b.pos.y > ball.pos.y) continue;
        const to = past ? d.pos : spot(b);
        const cost = det.hypot(b.pos.x - to.x, b.pos.y - to.y);
        if (cost < best) {
          best = cost;
          pick = i;
        }
      }
      if (pick < 0) continue;
      const b = free.splice(pick, 1)[0]!;
      const speed = diskParams(config, b).maxSpeed;
      // Close, chasing, or his man nearly on the runner: straight at him. Else to the spot, slowing onto it while the runner is well behind.
      const close = past || det.hypot(b.pos.x - d.pos.x, b.pos.y - d.pos.y) <= B.leadYds * 2 || d.pos.y - ball.pos.y < B.minAheadYds;
      const to = spot(b);
      // On his spot with the man still coming: edge upfield, facing him.
      if (!close && det.hypot(b.pos.x - to.x, b.pos.y - to.y) <= 1) out[b.id] = { type: 'seek', point: { x: b.pos.x, y: b.pos.y + B.leadYds }, speed: B.setSpeed, arrive: false };
      else out[b.id] = close ? toward(b, d) : { type: 'seek', point: to, speed, arrive: true };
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
