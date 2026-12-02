// Association football (soccer) markings as a field style (src/field_plan.js documents P and G). Lengths in field
// units; the pitch preset is in metres. The same field module as the gridiron: only this layout and the spec differ.
export const PITCH = {
  centre_circle: 9.15, spot: 0.22, // m
  penalty_area: { depth: 16.5, width: 40.32 }, goal_area: { depth: 5.5, width: 18.32 }, penalty_spot: 11,
  corner_arc: 1,
};

export const association = {
  label: 'Association football (soccer)',
  layout(spec, P, G) {
    const C = PITCH, { L, W, line: lw } = G, hl = L / 2, hw = W / 2;
    // touchlines and goal lines (part of the field), and the halfway line
    P.rect(-hw, -hl, -hw + lw, hl); P.rect(hw - lw, -hl, hw, hl); P.rect(-hw, -hl, hw, -hl + lw); P.rect(-hw, hl - lw, hw, hl);
    P.rect(-hw, -lw / 2, hw, lw / 2);
    P.ring(0, 0, C.centre_circle, lw); P.ring(0, 0, 0, C.spot);
    for (const s of [-1, 1]) {
      const g = s * hl, inward = -s; // the goal line and the way into the field
      for (const box of [C.penalty_area, C.goal_area]) {
        const z0 = g, z1 = g + inward * box.depth, hx = box.width / 2;
        P.rect(-hx, Math.min(z0, z1), -hx + lw, Math.max(z0, z1)); P.rect(hx - lw, Math.min(z0, z1), hx, Math.max(z0, z1));
        P.rect(-hx, z1 - lw / 2, hx, z1 + lw / 2);
      }
      const sz = g + inward * C.penalty_spot; P.ring(0, sz, 0, C.spot);
      // the penalty arc: the part of the circle round the spot that lies outside the penalty area
      const half = Math.acos(Math.min(1, (C.penalty_area.depth - C.penalty_spot) / C.centre_circle)), mid = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
      P.ring(0, sz, C.centre_circle, lw, mid - half, mid + half);
      // corner arcs, inside the field
      P.ring(-hw, g, C.corner_arc, lw, inward > 0 ? 0 : -Math.PI / 2, inward > 0 ? Math.PI / 2 : 0);
      P.ring(hw, g, C.corner_arc, lw, inward > 0 ? Math.PI / 2 : -Math.PI, inward > 0 ? Math.PI : -Math.PI / 2);
    }
    if (spec.logo.on) P.logo(0, 0, spec.logo.size, [1, 0]);
  },
};
