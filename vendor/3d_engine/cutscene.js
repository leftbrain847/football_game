// A short film inside a game: a few eased cuts told as data, some slow motion, black bars, one tap skips. The camera may follow a body, so a
// fall is tracked. Pure but for the letterbox: the game holds its own rules still and draws from the camera this gives.
//
//   const shot = { cuts: [{ seconds: 1, camera: [1.2, 1.4, 4], look: [0, 1.5, 0], fov: 44, to: { camera: [0.9, 1.3, 3] } },
//                         { seconds: 2, camera: [0.7, 0.4, 6], follow: 'victim', look: [0, 0.1, 0], fov: 50 }] };
//   const anchor = { x, y, z, heading };                                    // [right, up, out] is measured from here
//   const v = shotCamera(shot, anchor, aspect, CUTSCENE, t, (who) => bodyPoint(bodies.get(who)));   // { pos, at, fov, cut }
//   animate(shotAge(shot, t));  if (t > shotLength(shot)) end();
//   const bars = createLetterbox(() => end()); bars.show(true);             // body.cutscene while it is on: hide your HUD with it
//
// A cut: { seconds, camera, look, fov, to: { any of them, where it ends }, slow }. follow: look is measured from that body; ride: camera is.
// fit: m of margin, pulls the camera sideways until anchor.span is on screen.
export const CUTSCENE = {
  seconds: 3, slow: 0.6, // how long a shot that is one view lasts; animation seconds per real second
  bars: 0.075, className: '', // each black bar, share of the screen's height; a class for the layer (so that your controls leave its touches alone)
  body: { middle: 0.9, lying: 0.3 }, // m up a body that a following view looks at: standing or in the air, and down
};

/** A shot's cuts: a shot that is one view is one cut as long as C.seconds. */
export function cutsOf(shot, C = CUTSCENE) { return shot.cuts ?? [{ ...shot, seconds: shot.seconds ?? C.seconds }]; }
export const shotLength = (shot, C = CUTSCENE) => cutsOf(shot, C).reduce((s, c) => s + c.seconds, 0);
/** Which cut is on at t seconds into the shot, and how far through it (0..1). */
export function cutAt(shot, t, C = CUTSCENE) { const cuts = cutsOf(shot, C); let from = 0; for (let i = 0; ; i++) { const c = cuts[i]; if (i === cuts.length - 1 || t < from + c.seconds) return { cut: c, i, u: Math.max(0, Math.min(1, (t - from) / c.seconds)) }; from += c.seconds; } }
/** The animation's age at t seconds into the shot (each cut may run at its own speed). */
export function shotAge(shot, t, C = CUTSCENE) { let from = 0, age = 0; for (const c of cutsOf(shot, C)) { age += Math.max(0, Math.min(c.seconds, t - from)) * (c.slow ?? C.slow); from += c.seconds; } return age; }
/** The point of a drawn body a view follows. */
export function bodyPoint(p, C = CUTSCENE) {
  const up = p.standing === false && !p.air ? C.body.lying : C.body.middle, pitch = p.pitch ?? 0, h = p.heading ?? 0;
  return { x: p.x + Math.sin(h) * Math.sin(pitch) * up, y: (p.y ?? 0) + Math.cos(pitch) * up, z: p.z + Math.cos(h) * Math.sin(pitch) * up };
}

/** A spot in an anchor's frame ([right, up, out] from { x, y, z, heading }) in the world: [x, y, z]. */
export function inFrame(a, [right, up, out]) { const s = Math.sin(a.heading), c = Math.cos(a.heading); return [a.x + c * right + s * out, a.y + up, a.z - s * right + c * out]; }

/**
 * The camera for a shot at t seconds: { pos, at, fov, cut }. anchor: { x, y, z, heading, span? }; aspect: the screen's width / height;
 * find(who): the point of a followed body now ({ x, y, z }) or null, then that view is measured from the anchor.
 */
export function shotCamera(shot, anchor, aspect = 0.5, C = CUTSCENE, t = 0, find = null) {
  const { cut, i, u } = cutAt(shot, t, C), k = u * u * (3 - 2 * u);
  const view = (v) => {
    let [right, up, out] = v.camera;
    if (v.fit != null && anchor.span) right = Math.sign(right || 1) * Math.max(Math.abs(right), (anchor.span / 2 + v.fit) / (Math.tan((v.fov * Math.PI) / 360) * aspect));
    const from = (who, offset) => { const b = who ? find?.(who) : null; return inFrame(b ? { ...anchor, x: b.x, y: b.y, z: b.z } : anchor, offset); };
    return { pos: from(v.ride, [right, up, out]), at: from(v.follow, v.look), fov: v.fov };
  };
  const a = view(cut), b = cut.to ? view({ ...cut, ...cut.to }) : a, mix = (p, q) => p.map((n, j) => n + (q[j] - n) * k);
  return { pos: mix(a.pos, b.pos), at: mix(a.at, b.at), fov: a.fov + (b.fov - a.fov) * k, cut: i };
}

const CSS = `
#cutscene{position:fixed;inset:0;z-index:4;display:none;touch-action:none;-webkit-user-select:none;user-select:none}
#cutscene i{position:absolute;left:0;right:0;background:#000}
#cutscene i:first-of-type{top:0}#cutscene i:last-of-type{bottom:0}
#cutscene b{position:absolute;inset:0;opacity:0;pointer-events:none}
`;

/** The letterbox, and the tap (or key) that skips. The touch ends here: it fires nothing and moves nobody. -> { show(on) } */
export function createLetterbox(onSkip, C = CUTSCENE, doc = document) {
  const style = doc.createElement('style'); style.textContent = CSS; doc.head.appendChild(style);
  const el = Object.assign(doc.createElement('div'), { id: 'cutscene', className: C.className, innerHTML: '<i></i><i></i><b></b>' }); doc.body.appendChild(el);
  for (const b of el.querySelectorAll('i')) b.style.height = `${C.bars * 100}%`;
  let shown = false, down = null;
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); down = e.pointerId; });
  el.addEventListener('pointerup', (e) => { e.stopPropagation(); if (down === e.pointerId) { down = null; onSkip(); } });
  addEventListener('keydown', (e) => { if (!shown) return; e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat) onSkip(); }, { capture: true });
  const glare = el.querySelector('b');
  return { flash(opacity, color) { glare.style.opacity = String(opacity); if (color) glare.style.background = color; }, show(on) { if (on === shown) return; shown = on; down = null; el.style.display = on ? 'block' : 'none'; doc.body.classList.toggle('cutscene', on); } };
}
