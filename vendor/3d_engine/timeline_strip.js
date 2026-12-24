// A thin line of what is coming: the run's length as a bar a few pixels tall, a mark per event you know about, and where
// you are now. Small enough to live over the game without covering it; a mark's name shows only when it is next or just
// happened. The layout is pure; mountTimelineStrip is the DOM (system fonts, no touches taken).
//
//   const strip = mountTimelineStrip(hud, { width: 180 });
//   strip.update(clockMin, { length: 20, events: [{ id, at, label, known, tone: 'target'|'help'|'end' }] });
export const TIMELINE = { width: 176, height: 4, soonMin: 2.5, justMin: 0.35, tones: { target: '#e5483a', help: '#5aa9e6', end: '#f2d04a', plain: '#f6ead0' }, unknown: 'rgba(246,234,208,.3)', family: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif' };
/** { now: 0..1, marks: [{ id, x: 0..1, known, past, tone }], next: { label, inMin } | null }. next: the event just happening, else the first known one within soonMin. Pure. */
export function timelineLayout(min, { length, events }, C = TIMELINE) {
  const clamp = (v) => Math.max(0, Math.min(1, v)), marks = events.map((e) => ({ id: e.id, x: clamp(e.at / length), known: !!e.known, past: e.at < min, tone: e.tone ?? 'plain' }));
  const known = events.filter((e) => e.known).sort((a, b) => a.at - b.at), just = known.filter((e) => min >= e.at && min - e.at <= C.justMin).at(-1), soon = known.find((e) => e.at > min && e.at - min <= C.soonMin), n = just ?? soon;
  return { now: clamp(min / length), marks, next: n ? { id: n.id, label: n.label, inMin: Math.max(0, n.at - min) } : null };
}
export function mountTimelineStrip(host, o = {}, C = TIMELINE) {
  const W = o.width ?? C.width, root = document.createElement('div'); root.className = 'timeline_strip'; root.style.cssText = `width:${W}px;max-width:48vw;pointer-events:none;font:600 10px/1.2 ${C.family};color:#f6ead0;text-shadow:0 1px 2px rgba(0,0,0,.8);text-align:center`;
  const bar = document.createElement('div'); bar.style.cssText = `position:relative;height:${C.height}px;border-radius:3px;background:rgba(20,13,8,.5);margin:3px 0 2px`;
  const fill = document.createElement('div'); fill.style.cssText = 'position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:rgba(246,234,208,.45)'; bar.appendChild(fill);
  const text = document.createElement('div'); text.style.cssText = 'height:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:opacity .4s'; root.append(bar, text); host.appendChild(root);
  const dots = new Map(); let lastText = null;
  return {
    root,
    update(min, data) {
      const L = timelineLayout(min, data, C); fill.style.width = `${L.now * 100}%`;
      for (const m of L.marks) { let d = dots.get(m.id); if (!d) { d = document.createElement('i'); bar.appendChild(d); dots.set(m.id, d); } const k = `${m.known}|${m.past}`; if (d.dataset.k !== k) { d.dataset.k = k; d.style.cssText = `position:absolute;top:50%;left:${m.x * 100}%;width:${m.known ? 7 : 4}px;height:${m.known ? 7 : 4}px;margin:${m.known ? '-3.5px 0 0 -3.5px' : '-2px 0 0 -2px'};border-radius:50%;background:${m.known ? C.tones[m.tone] ?? C.tones.plain : C.unknown};opacity:${m.past ? 0.4 : 1};box-shadow:0 0 0 1px rgba(20,13,8,.6)`; } }
      const s = L.next ? (L.next.inMin > 0 ? `${L.next.label} · ${Math.floor(L.next.inMin)}:${String(Math.floor((L.next.inMin % 1) * 60)).padStart(2, '0')}` : L.next.label) : ''; if (s !== lastText) { text.textContent = s; text.style.opacity = s ? 1 : 0; lastText = s; }
    },
  };
}
