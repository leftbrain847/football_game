// The gridiron: American football's markings as a field style (src/field_plan.js documents P and G). Plain data and
// one layout function; imports nothing from src/. All lengths in field units (yards on the presets).
//
// What it paints, NFL rulebook names in brackets: the boundary band outside the sidelines and end lines (the 6 ft
// border), goal lines twice the line width, a line every lines.every with a small gap at each sideline, ticks every
// yard inside each sideline and along both hash rows (inbounds lines), the try line, numbers every numbers.every with
// their tops toward the nearer sideline and arrows pointing to the nearer goal, painted end zones with their words
// (bottoms toward the goal line, read from midfield), team-area boxes outside each sideline and the midfield logo slot.
export const GRIDIRON = {
  goal_line: 2, // goal line width, in line widths (8 in on a 4 in line)
  line_gap: 2, // yard lines stop this many line widths short of the sideline
  tick_inset: 2, // sideline ticks start this many line widths in from the sideline
  digit_gap: 0.18, // space between the two digits of a number (each side of the line), in number heights
  arrow: { depth: 0.25, base: 0.5, gap: 0.12 }, // in number heights: along the field, across it, gap from the digit
  end_text_width: 0.84, // end zone words use at most this share of the width
  team_line: 1.5, // team-area outline, in line widths
};

const LOGO_UP = { 0: [1, 0], 90: [0, -1], 180: [-1, 0], 270: [0, 1] };

export const gridiron = {
  label: 'Gridiron (American football)',
  layout(spec, P, G) {
    const C = GRIDIRON, { L, W, E, line: lw } = G, hl = L / 2, hw = W / 2, b = Math.max(lw, spec.lines.boundary);
    const ez = spec.end_zone, num = spec.numbers, hs = spec.hashes, ln = spec.lines, ta = spec.team_area, gw = lw * C.goal_line;
    // end zones, painted under the lines
    if (ez.fill && E > 0) { P.fill(-hw, -hl - E, hw, -hl - gw, ez.color_a); P.fill(-hw, hl + gw, hw, hl + E, ez.color_b); }
    // boundary band, outside the field of play
    P.rect(-hw - b, -hl - E - b, -hw, hl + E + b); P.rect(hw, -hl - E - b, hw + b, hl + E + b);
    P.rect(-hw, -hl - E - b, hw, -hl - E); P.rect(-hw, hl + E, hw, hl + E + b);
    // goal lines: in the end zone, their field edge on the goal
    if (E > 0) P.repeat(-hw, -hl - gw, hw, -hl, 0, L + gw, 2);
    // a line every lines.every
    const every = ln.every, gap = lw * C.line_gap;
    if (every > 0) { const n = Math.floor(L / every - 1e-9); if (n >= 1) P.repeat(-hw + gap, -hl + every - lw / 2, hw - gap, -hl + every + lw / 2, 0, every, n); }
    // ticks every unit: inside each sideline and along both hash rows
    const n1 = Math.floor(L - 1e-9);
    if (ln.ticks && n1 >= 1) {
      const t0 = -hl + 1 - lw / 2, t1 = -hl + 1 + lw / 2, ti = lw * C.tick_inset;
      P.repeat(-hw + ti, t0, -hw + ti + ln.tick_length, t1, 0, 1, n1); P.repeat(hw - ti - ln.tick_length, t0, hw - ti, t1, 0, 1, n1);
      if (hs.width > 0) { const h = hs.width / 2; P.repeat(-h - hs.length, t0, -h, t1, 0, 1, n1); P.repeat(h, t0, h + hs.length, t1, 0, 1, n1); }
    } else if (hs.width > 0 && every > 0) { // hashes only on the lines
      const h = hs.width / 2, n = Math.floor(L / every - 1e-9) + 1;
      P.repeat(-h - hs.length, -hl - lw / 2, -h, -hl + lw / 2, 0, every, n); P.repeat(h, -hl - lw / 2, h + hs.length, -hl + lw / 2, 0, every, n);
    }
    // the try line: a short mark at the middle, conversion units out from each goal
    if (ln.conversion > 0 && ln.conversion < hl) P.repeat(-0.5, -hl + ln.conversion - lw / 2, 0.5, -hl + ln.conversion + lw / 2, 0, L - 2 * ln.conversion, 2);
    // numbers and arrows: tops toward the nearer sideline, so the far side reads upright from side A
    if (num.on && num.every > 0) {
      const h = num.height, dw = h * (2 / 3), g = h * C.digit_gap, A = C.arrow;
      for (let k = num.every; k < L - 1e-9; k += num.every) {
        const label = String(Math.round(Math.min(k, L - k))), z = -hl + k;
        for (const s of [-1, 1]) {
          const cx = s * (hw - num.inset), up = [s, 0]; // the glyph's right points along +z on side B, -z on side A
          const right = s; // z component of the glyph's right vector (-uz, ux) = (0, s)
          const digits = label.split(''), n = digits.length, span = n * dw + (n - 1) * g;
          digits.forEach((ch, i) => { const off = -span / 2 + dw / 2 + i * (dw + g); P.glyph(ch, cx, z + right * off, dw, h, up, num.color); });
          if (num.arrows && Math.abs(k - hl) > 1e-6) {
            const toward = k < hl ? -1 : 1, az = z + toward * (span / 2 + A.gap * h + (A.depth * h) / 2);
            const ax = cx + s * (h / 2 - (A.base * h) / 2); // level with the top of the number
            P.glyph(toward === right ? '>' : '<', ax, az, A.depth * h, A.base * h, up, num.color);
          }
        }
      }
    }
    // words in the end zones, bottoms toward the goal line
    if (E > 0) {
      if (ez.text_a) P.text('end_zone_a', ez.text_a, 0, -hl - E / 2, Math.min(ez.text_height, E * 0.9), W * C.end_text_width, [0, -1], ez.text_color, num.font);
      if (ez.text_b) P.text('end_zone_b', ez.text_b, 0, hl + E / 2, Math.min(ez.text_height, E * 0.9), W * C.end_text_width, [0, 1], ez.text_color, num.font);
    }
    // team areas: a box outside each sideline, from the `from` line to the same line on the other half
    if (ta.on && ta.from < hl) for (const s of [-1, 1]) {
      const x0 = s * (hw + b + ta.gap), x1 = s * (hw + b + ta.gap + ta.depth);
      P.frame(x0, -hl + ta.from, x1, hl - ta.from, lw * C.team_line, ta.color);
    }
    if (spec.logo.on) P.logo(0, 0, spec.logo.size, LOGO_UP[spec.logo.turn] || LOGO_UP[0]);
  },
};
