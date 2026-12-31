// scratch_b.ts
var D = DEFAULT_LEAGUE_SIM_CONFIG;
var w = newWorld(generateFranchise(2027), { adaptive: true });
var s = newSeason(w.franchise, D);
var wh = mergeWarehouses(nextWeekGames(s).slice(0, 6).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: D.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w).ep, log: { season: s.year, week: 1 } }).log));
var ep = coachingOf(w).ep;
var L = 12;
var passes = wh.plays.map((r3, i) => i).filter((i) => {
  const r3 = wh.plays[i];
  return !isKickRow(r3) && returnIdOf(wh, r3) === null && r3[COL.kind] === 0 && r3[COL.target] >= 0;
}).filter((_, k) => k % 2 === 0).slice(0, 150);
var exact = 0;
var branches = 0;
var took = 0;
var used = 0;
var act2 = [];
var same = [];
var pickd = [];
var sds = [];
var better = 0;
var ex = null;
var mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
var sd = (a) => {
  const m2 = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m2) ** 2, 0) / (a.length - 1));
};
var t0 = Date.now();
for (const i of passes) {
  const { config, setup, inputs } = snapOf(wh, i);
  const by = /* @__PURE__ */ new Map();
  for (const x of inputs) by.set(x.tick, [...by.get(x.tick) ?? [], x.input]);
  let st = createPlay(config, setup), at2 = null, who = "";
  while (st.phase !== "resolved" && st.tick < 2e3) {
    const before = st;
    st = step(st, by.get(st.tick) ?? [], config);
    if (!at2) {
      const e = st.events.find((x) => x.type === "throw");
      if (e) {
        at2 = before;
        who = e.receiverId;
      }
    }
  }
  if (stateCheck(st) === wh.plays[i][COL.check]) exact++;
  if (!at2 || !who) continue;
  used++;
  const worth = (e) => worthOf({ drive: config, config, setup }, e, [], ep), real = worth(st);
  const men = at2.disks.filter((d) => d.side === "offense" && d.id !== who && (d.role === "WR" || d.role === "TE" || d.role === "RB")).map((d) => d.id);
  const tryIt = (id) => {
    const v = [], ends = [];
    for (let k = 0; k < L; k++) {
      let x = { ...at2, rng: (at2.rng ^ Math.imul(k + 1, 2654435761)) >>> 0 }, first = true, thrown = false;
      while (x.phase !== "resolved" && x.tick < 2e3) {
        x = step(x, first ? [{ type: "throw", receiverId: id }] : [], config);
        if (first) thrown = x.events.some((e) => e.type === "throw" && e.receiverId === id);
        first = false;
      }
      if (!thrown) return null;
      branches++;
      v.push(worth(x));
      ends.push(x);
    }
    return { v, ends };
  };
  const mine = tryIt(who);
  if (!mine) continue;
  const alts = men.map((id) => ({ id, r: tryIt(id) })).filter((a) => a.r);
  act2.push(real);
  same.push(mean(mine.v.slice(6)));
  sds.push(sd(mine.v));
  const all2 = [{ id: who, r: mine }, ...alts].sort((a, b) => mean(b.r.v.slice(0, 6)) - mean(a.r.v.slice(0, 6)));
  const best2 = all2[0];
  pickd.push(mean(best2.r.v.slice(6)));
  if (best2.id !== who) better++;
  const g = mean(best2.r.v) - mean(mine.v);
  if (best2.id !== who && (!ex || g > ex.g)) ex = { g, i, who, to: best2.id, real, realYds: st.result?.yards, asThrown: mine.ends.map((e) => Math.round(e.result?.yards ?? 0)), instead: best2.r.ends.map((e) => Math.round(e.result?.yards ?? 0)), instYac: best2.r.ends.map((e) => Math.round(e.result?.yacYards ?? 0)), down: setup.down, dist: setup.distance };
}
took = Date.now() - t0;
console.log({ passes: passes.length, exact, used, scored: act2.length, branches, sec: took / 1e3, msPerBranch: +(took / branches).toFixed(1), realMean: mean(act2), sameThrowNewLuck: mean(same), bestPickHeldOut: mean(pickd), gain: mean(pickd.map((p, k) => p - same[k])), gainSe: sd(pickd.map((p, k) => p - same[k])) / Math.sqrt(act2.length), betterElsewhere: better / act2.length, luckSd: mean(sds) });
console.log(ex);
console.log("packed json KB a game", JSON.stringify(packWarehouse(wh)).length / 1024 / 6, "rows/game", wh.plays.length / 6, "cols", wh.plays[0].length);
