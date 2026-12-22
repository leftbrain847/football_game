/**
 * The field look (J, 2026-12-06: "the screen is too busy in colors. Red zone works because it's light dots on a dark
 * gray background ... I think I need options like my red/ blue toy soldiers on a red zone style black background").
 * A look is the whole picture's palette in one choice: the field (turf, lines, numbers, end zones), the venue (the
 * stadium and its sky, or a studio: no stands, a flat background, a white key light), how the 22 are painted (their
 * uniforms, or each side one solid color), and the marks on the turf (ball, line of scrimmage, routes, shadows) so
 * they still read on a dark field. `broadcast` is the game as it always was; `toy` (toy soldiers in each team's light or
 * dark kit, J 2026-12-11) is the default.
 *
 * Pure: the 3D side (src/client/game/stage.ts, world.ts) reads it; src/client/field_look.ts stores the choice. Only
 * the picture changes: the engine, the sim and every result are the same under any look.
 */
import type { ToySide } from './toy';
import { contrast, DEFAULT_MATCHUP, DEFAULT_TEAM_PAINT, matchupPaint, teamPaint, type Matchup, type MatchupConfig, type MatchupMode, type TeamColors, type TeamPaintConfig, type TeamPaletteIn } from './team_paint';

export type FieldLookId = 'toy' | 'toyFlip' | 'broadcast' | 'toyBlack' | 'toyGray' | 'blueRed' | 'lightDark';

/** Overrides for the pro field preset (3d_engine's field spec, kits/football/presets/pro_field.json); each part merges onto the preset's. */
export interface FieldSpecOverrides {
  turf?: { kind?: 'grass' | 'artificial'; pattern?: 'stripes' | 'checks' | 'none'; color?: string; strength?: number; wear?: number };
  lines?: { color?: string };
  numbers?: { on?: boolean; color?: string };
  end_zone?: { fill?: boolean; text_a?: string; text_b?: string };
  team_area?: { on?: boolean };
  logo?: { on?: boolean };
}

export interface VenueLook {
  /** The venue's own light (the stadium's sky and sun) or the studio (a flat background, one white key light). */
  light: 'venue' | 'studio';
  /** The studio's flat background color (#rrggbb). */
  background: string;
  /** Build the stands, crowd, boards and towers (false: only the goal posts on the field). */
  stands: boolean;
}

/** The marks on the turf, where a look needs them other than the defaults (src/client/game/world.ts `MarksConfig`). */
export interface MarksLook {
  ball?: { color: string; lace: string };
  losColor?: string;
  gainColor?: string;
  /**
   * The blob under each player and under the ball. A color makes it a soft light pool of that color instead of a dark
   * shadow (a dark shadow can't be seen on a near-black field).
   */
  shadow?: { color: string | null; opacity: number };
  ballShadow?: { color: string | null; opacity: number };
  /** Receiver tints, left to right (routes, rings, dots): one neutral for every receiver on a dark look. */
  tints?: readonly string[];
  /** A catch dot (and his ring) turns toward this as it opens: the lit receiver stands out in gold. */
  lit?: string | null;
}

export interface FieldLook {
  id: FieldLookId;
  label: string;
  /** One line under the choice. */
  note: string;
  /** Field spec overrides; null: the pro field as it is. */
  field: FieldSpecOverrides | null;
  /** Draw the field in flat colors (no grass or wear textures). */
  flat: boolean;
  venue: VenueLook;
  /**
   * How the players are painted: `teams` each team solid in its own primary, lifted against the turf
   * (src/game/team_paint.ts); `matchup` each team in one of its light or dark kits and the board picked to suit
   * (`matchupPaint`; `lookFor` gives the board); fixed colors by side (#rrggbb); null: the teams' uniforms. Play rep
   * keeps its own toy choice over this.
   */
  paint: 'teams' | 'matchup' | Record<ToySide, string> | null;
  /**
   * A matchup look's modes (none: all of `DEFAULT_MATCHUP.modes`). When no choice in them meets the floors for two
   * teams (Toy, light: two teams whose darks are too alike, ~1% of league pairings), the look falls back to all modes.
   */
  modes?: readonly MatchupMode[];
  marks: MarksLook | null;
  /** The small preview: field, a line, offense, defense (a team-paint look shows two sample team colors). */
  swatch: { field: string; line: string; offense: string; defense: string };
}

const DARK_MARKS: MarksLook = {
  ball: { color: '#f1ede3', lace: '#6b3a1e' },
  losColor: '#e9ebee',
  gainColor: '#ffd21f',
  shadow: { color: '#c9ced8', opacity: 0.16 },
  ballShadow: { color: '#c9ced8', opacity: 0.3 },
  tints: ['#c3c7cf', '#c3c7cf', '#c3c7cf', '#c3c7cf', '#c3c7cf'],
  lit: '#ffc93c',
};

/** A flat board (dark, or the flipped matchup's light one): flat turf, quiet lines, no end zone paint, team areas or logo. */
const flatField = (turf: string, line: string, numbers: string | null = null): FieldSpecOverrides => ({
  turf: { kind: 'artificial', pattern: 'none', color: turf, strength: 0, wear: 0 },
  lines: { color: line },
  numbers: numbers ? { on: true, color: numbers } : { on: false },
  end_zone: { fill: false, text_a: '', text_b: '' },
  team_area: { on: false },
  logo: { on: false },
});

/** The light board's marks (the flipped matchup): a brown ball, a dark line of scrimmage, dark shadows, dark tints. */
const LIGHT_MARKS: MarksLook = {
  ball: { color: '#6b3a1e', lace: '#f2f2ee' },
  losColor: '#2a2d33',
  gainColor: '#c78a00',
  shadow: { color: null, opacity: 0.3 },
  ballShadow: { color: null, opacity: 0.45 },
  tints: ['#3a3e46', '#3a3e46', '#3a3e46', '#3a3e46', '#3a3e46'],
  lit: '#b87800',
};

const STUDIO = (background: string): VenueLook => ({ light: 'studio', background, stands: false });
const TOY_COLORS = { offense: '#2f6fde', defense: '#d8432f' };

export const FIELD_LOOK = {
  /** The choices, the default first. */
  looks: [
    {
      id: 'toy', label: 'Toy', note: 'Toy soldiers, each team in one of its light or dark kits, on the board that keeps the two apart (light on dark, light v dark, or flipped).',
      field: flatField(DEFAULT_MATCHUP.boards.dark, '#2c3038', null), flat: true, venue: STUDIO('#07080a'), paint: 'matchup', marks: DARK_MARKS,
      swatch: { field: DEFAULT_MATCHUP.boards.dark, line: '#2c3038', offense: '#f2f2ee', defense: '#ff8784' },
    },
    {
      id: 'toyFlip', label: 'Toy, light', note: 'Toy soldiers flipped: each team in a dark kit on a light board.',
      field: flatField(DEFAULT_MATCHUP.boards.light, '#bdb8aa'), flat: true, venue: STUDIO('#cfcabd'), paint: 'matchup', modes: ['darkOnLight'], marks: LIGHT_MARKS,
      swatch: { field: DEFAULT_MATCHUP.boards.light, line: '#bdb8aa', offense: '#4c5da3', defense: '#c8102e' },
    },
    {
      id: 'broadcast', label: 'Broadcast', note: 'The stadium, grass and the teams\' uniforms.',
      field: null, flat: false, venue: { light: 'venue', background: '#000000', stands: true }, paint: null, marks: null,
      swatch: { field: '#41603a', line: '#f4f4ef', offense: '#14305e', defense: '#8c1d24' },
    },
    {
      id: 'toyBlack', label: 'Black', note: 'Toy soldiers on a black board, each team painted in its own color, brightened to stand out.',
      field: flatField('#0d0f12', '#2c3038', null), flat: true, venue: STUDIO('#07080a'), paint: 'teams', marks: DARK_MARKS,
      swatch: { field: '#0d0f12', line: '#2c3038', offense: '#4f8fe8', defense: '#e0a23a' },
    },
    {
      id: 'toyGray', label: 'Gray', note: 'Toy soldiers on a dark gray field, each team painted in its own color, brightened to stand out.',
      field: flatField('#2a2d33', '#4a4f58', '#34373e'), flat: true, venue: STUDIO('#1b1d21'), paint: 'teams', marks: DARK_MARKS,
      swatch: { field: '#2a2d33', line: '#4a4f58', offense: '#6aa1ee', defense: '#e0a23a' },
    },
    {
      id: 'blueRed', label: 'Blue v red', note: 'Blue v red toy soldiers on a black board, whoever is playing.',
      field: flatField('#0d0f12', '#2c3038', null), flat: true, venue: STUDIO('#07080a'), paint: TOY_COLORS, marks: DARK_MARKS,
      swatch: { field: '#0d0f12', line: '#2c3038', offense: TOY_COLORS.offense, defense: TOY_COLORS.defense },
    },
    {
      id: 'lightDark', label: 'Light on dark', note: 'Light dots on dark gray: the offense in white, the defense in soft red.',
      field: flatField('#2a2d33', '#4a4f58', '#34373e'), flat: true, venue: STUDIO('#1b1d21'), paint: { offense: '#ecebe6', defense: '#d07a70' }, marks: DARK_MARKS,
      swatch: { field: '#2a2d33', line: '#4a4f58', offense: '#ecebe6', defense: '#d07a70' },
    },
  ] as readonly FieldLook[],
  /** localStorage key for the choice. */
  key: 'football-game.field-look.v1',
  heading: 'Field look',
  /** How team colors are lifted and kept apart on the team-paint looks. */
  teamPaint: DEFAULT_TEAM_PAINT as TeamPaintConfig,
  /** The matchup looks' kits, board and floors. */
  matchup: DEFAULT_MATCHUP as MatchupConfig,
  blurb: 'How the field and players are drawn. Play is the same in every look.',
};

export const DEFAULT_FIELD_LOOK: FieldLook = FIELD_LOOK.looks[0]!;

/**
 * The default for someone who never picked a look (J, 2026-12-11: "I think this toy soldier aesthetic is the future of
 * this game ... So make it default"). A stored choice, Broadcast included, is kept.
 */
export function parseFieldLook(raw: unknown, looks: readonly FieldLook[] = FIELD_LOOK.looks): FieldLook {
  return looks.find((l) => l.id === raw) ?? looks[0] ?? DEFAULT_FIELD_LOOK;
}

type Spec = Record<string, unknown>;
const isObj = (v: unknown): v is Spec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The field spec under a look: each override part merged onto the spec's own (a new object; `spec` is untouched). */
export function lookFieldSpec(spec: Spec, look: FieldLook): Spec {
  if (!look.field) return spec;
  const out: Spec = { ...spec };
  for (const [k, v] of Object.entries(look.field)) out[k] = isObj(v) && isObj(spec[k]) ? { ...(spec[k] as Spec), ...v } : v;
  return out;
}

/** The look on Oklahoma Run's endless field: nothing painted that isn't the same every 10 yards (numbers, team areas, a logo), since the field slides back under a long run. */
export function endlessLook(look: FieldLook): FieldLook {
  return { ...look, field: { ...look.field, numbers: { on: false }, team_area: { on: false }, logo: { on: false } } };
}

/** Whether the look draws the midfield logo. */
export function lookHasLogo(look: FieldLook): boolean {
  return look.field?.logo?.on !== false;
}

/** The marks config under a look: its parts over `base` (a new object). */
export function lookMarks<M extends { ball: { color: string; lace: string }; losColor: string; gainColor: string; shadow: { opacity: number; color?: string | null }; ballShadow: { opacity: number; color?: string | null } }>(base: M, look: FieldLook): M {
  const m = look.marks;
  if (!m) return base;
  return {
    ...base,
    ...(m.ball ? { ball: { ...base.ball, ...m.ball } } : {}),
    ...(m.losColor ? { losColor: m.losColor } : {}),
    ...(m.gainColor ? { gainColor: m.gainColor } : {}),
    ...(m.shadow ? { shadow: { ...base.shadow, ...m.shadow } } : {}),
    ...(m.ballShadow ? { ballShadow: { ...base.ballShadow, ...m.ballShadow } } : {}),
  };
}

/** The receiver tints under a look (the screen's own, unless the look has its own). */
export function lookTints(base: readonly string[], look: FieldLook): string[] {
  return [...(look.marks?.tints?.length ? look.marks.tints : base)];
}

/** Paint for the figures: by side (offense, defense), or by team (`team[0]` home, `team[1]` away); null: uniforms. */
export type FigurePaint = Record<ToySide, string | null> | { team: [string, string] } | null;

/** The look's turf color (#rrggbb): what team paint is lifted against. */
export function lookTurf(look: FieldLook): string {
  return look.field?.turf?.color ?? look.swatch.field;
}

/**
 * How the figures are painted: Play rep's toy choice when it's a rep, else the look's (team paint from the two
 * teams' colors, home first, lifted against the look's turf).
 */
export function lookPaint(look: FieldLook, rep: Record<ToySide, string | null> | null, teams?: [TeamPaletteIn, TeamPaletteIn], cfg: TeamPaintConfig = FIELD_LOOK.teamPaint, mcfg: MatchupConfig = FIELD_LOOK.matchup): FigurePaint {
  if (rep) return rep;
  if (look.paint === 'matchup') {
    if (!teams) return null;
    const m = lookMatchup(look, teams, mcfg);
    return { team: [m.home, m.away] };
  }
  if (look.paint !== 'teams') return look.paint;
  if (!teams) return null;
  const p = teamPaint(teams[0], teams[1], lookTurf(look), cfg);
  return { team: [p.home, p.away] };
}

/** A matchup look's pick for two teams: in its own modes, or in all of them if none of its own meets the floors. */
export function lookMatchup(look: FieldLook, teams: [TeamPaletteIn, TeamPaletteIn], mcfg: MatchupConfig = FIELD_LOOK.matchup): Matchup {
  const own = matchupPaint(teams[0], teams[1], mcfg, look.modes ?? mcfg.modes);
  return own.ok || !look.modes ? own : matchupPaint(teams[0], teams[1], mcfg, mcfg.modes);
}

/**
 * The look as drawn for these two teams: a matchup look's board (dark or light, `matchupPaint`) with its field, venue
 * and marks; any other look (or no teams) as it is.
 */
export function lookFor(look: FieldLook, teams?: [TeamPaletteIn, TeamPaletteIn], mcfg: MatchupConfig = FIELD_LOOK.matchup): FieldLook {
  if (look.paint !== 'matchup' || !teams) return look;
  const m = lookMatchup(look, teams, mcfg);
  const wanted = m.board === 'light' ? 'toyFlip' : 'toy';
  const board = FIELD_LOOK.looks.find((l) => l.id === wanted);
  if (!board || board.id === look.id) return look;
  return { ...look, field: board.field, venue: board.venue, marks: board.marks, flat: board.flat };
}

/**
 * The board under Play rep's toy colors (src/game/toy.ts: fixed colors by side, whoever plays), on a studio look: the
 * look as drawn if both colors reach the matchup's board floor (`boardMin`, 3:1) on its turf, else the dark board, else
 * the light board, else Broadcast (the grass and stadium). Uniforms (no rep colors) or a stadium look the player chose:
 * the look as it is.
 */
export function lookForRep(drawn: FieldLook, rep: Record<ToySide, string | null> | null, mcfg: MatchupConfig = FIELD_LOOK.matchup): FieldLook {
  const cols = rep ? [rep.offense, rep.defense].filter((c): c is string => !!c && HEX.test(c)) : [];
  if (cols.length === 0 || drawn.venue.light !== 'studio') return drawn;
  const reads = (l: FieldLook) => cols.every((c) => contrast(c, lookTurf(l)) >= mcfg.boardMin);
  const byId = (id: FieldLookId) => FIELD_LOOK.looks.find((l) => l.id === id);
  for (const l of [drawn, byId('toy'), byId('toyFlip')]) if (l && reads(l)) return l === drawn ? drawn : { ...drawn, field: l.field, venue: l.venue, marks: l.marks, flat: l.flat };
  const b = byId('broadcast');
  return b ? { ...drawn, field: b.field, venue: b.venue, marks: b.marks, flat: b.flat } : drawn;
}

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const hex = (c: number[]): string => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

/** A tint turned toward the look's lit color by `share` (0-1); no lit color (or a bad one): the tint. */
export function litTint(tint: string, look: FieldLook, share: number): string {
  const lit = look.marks?.lit;
  if (!lit || !HEX.test(lit) || !HEX.test(tint)) return tint;
  const s = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  const a = rgb(tint);
  const b = rgb(lit);
  return hex(a.map((v, i) => v + (b[i]! - v) * s));
}

/** Every look's colors as #rrggbb, and the dark looks' marks complete: what the tests hold. */
export function lookColors(look: FieldLook): string[] {
  const out: string[] = [look.venue.background, ...Object.values(look.swatch)];
  if (look.paint && look.paint !== 'teams' && look.paint !== 'matchup') out.push(look.paint.offense, look.paint.defense);
  const f = look.field;
  if (f?.turf?.color) out.push(f.turf.color);
  if (f?.lines?.color) out.push(f.lines.color);
  if (f?.numbers?.color) out.push(f.numbers.color);
  const m = look.marks;
  if (m) {
    if (m.ball) out.push(m.ball.color, m.ball.lace);
    for (const c of [m.losColor, m.gainColor, m.shadow?.color, m.ballShadow?.color, m.lit, ...(m.tints ?? [])]) if (c) out.push(c);
  }
  return out;
}
