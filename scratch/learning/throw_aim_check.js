// scratch_c.ts
var D = DEFAULT_LEAGUE_SIM_CONFIG;
var w = newWorld(generateFranchise(2027), { adaptive: true });
var s = newSeason(w.franchise, D);
var wh = mergeWarehouses(nextWeekGames(s).slice(0, 6).map((g) => playGame(w.franchise, g.home, g.away, gameSeed(w.franchise, s.year, g.id), { config: D.game, staffs: staffsOf(coachingOf(w), g.home, g.away, s.tape), ep: coachingOf(w).ep, log: { season: s.year, week: 1 } }).log));
var ep = coachingOf(w).ep;
var passes = wh.plays.map((r3, i) => i).filter((i) => {
  const r3 = wh.plays[i];
  return !isKickRow(r3) && returnIdOf(wh, r3) === null && r3[COL.kind] === 0 && r3[COL.target] >= 0;
});
var m2 = (a) => {
  const u = a.reduce((x, y) => x + y, 0) / a.length;
  return u.toFixed(3) + " se " + Math.sqrt(a.reduce((x, y) => x + (y - u) ** 2, 0) / (a.length - 1) / a.length).toFixed(3);
};
var real = [];
var forcedSame = [];
var aiNew = [];
var forcedNew = [];
var gap = [];
var K = 6;
var stick = 0;
for (const i of passes) {
  const { config, setup, inputs } = snapOf(wh, i);
  const by = /* @__PURE__ */ new Map();
  for (const x of inputs) by.set(x.tick, [...by.get(x.tick) ?? [], x.input]);
  let st = createPlay(config, setup), at2 = null, e0 = null;
  while (st.phase !== "resolved" && st.tick < 2e3) {
    const b = st;
    st = step(st, by.get(st.tick) ?? [], config);
    if (!at2) {
      const e = st.events.find((x) => x.type === "throw");
      if (e) {
        at2 = b;
        e0 = e;
      }
    }
  }
  const worth = (e) => worthOf({ drive: config, config, setup }, e, [], ep);
  const go = (inp, rng) => {
    let x = { ...at2, rng }, f = true, ev = null;
    while (x.phase !== "resolved" && x.tick < 2e3) {
      x = step(x, f ? inp : [], config);
      f = false;
      ev ??= x.events.find((q) => q.type === "throw") ?? null;
    }
    return [worth(x), ev];
  };
  real.push(worth(st));
  const [fv, fe] = go([{ type: "throw", receiverId: e0.receiverId }], at2.rng);
  forcedSame.push(fv);
  if (fe) gap.push(Math.hypot(fe.target.x - e0.target.x, fe.target.y - e0.target.y));
  for (let k = 1; k <= K; k++) {
    const r3 = (at2.rng ^ Math.imul(k, 2654435761)) >>> 0;
    const [v, ev] = go([], r3);
    aiNew.push(v);
    if (ev?.receiverId === e0.receiverId) stick++;
    forcedNew.push(go([{ type: "throw", receiverId: e0.receiverId }], r3)[0]);
  }
}
console.log({ n: passes.length, real: m2(real), "engine own throw, new luck": m2(aiNew), "same man again, my input, same luck": m2(forcedSame), "my input, new luck": m2(forcedNew), stick: stick / aiNew.length, aimGapYds: m2(gap) });
