/**
 * The saved shapes, as TypeScript types. A team is plain JSON: no classes, no functions, no meshes. schema.ts holds
 * each field's range, choices and default; these types only name the shape.
 *
 * ColorRef: a hex code ('#0b2545') or a palette name ('primary' | 'secondary' | 'accent' | 'dark' | 'light').
 */
export type PaletteKey = 'primary' | 'secondary' | 'accent' | 'dark' | 'light';
export type ColorRef = string;
export type Palette = Record<PaletteKey, string>;

/** The uniform shape the 3D gear reads (agreed with 3d_engine; extensions only add keys). */
export interface Uniform {
  helmet: {
    shell: ColorRef;
    facemask: ColorRef;
    facemaskStyle: 'two_bar' | 'three_bar' | 'cage' | 'open';
    finish: 'matte' | 'gloss' | 'metallic';
    stripe: { style: 'none' | 'single' | 'double' | 'triple' | 'tiger'; colors: ColorRef[] };
    decal: { kind: 'logo' | 'number' | 'none'; placement: 'sides' | 'sides_and_back' | 'front' | 'back'; size: number };
  };
  jersey: {
    body: ColorRef;
    sleeve: ColorRef;
    yoke: ColorRef;
    collar: ColorRef;
    collarStyle: 'v_neck' | 'round' | 'crew';
    sleeveStripes: { count: number; colors: ColorRef[] };
    number: { fill: ColorRef; outline: ColorRef; outlineWidth: number; font: string; onSleeves: boolean; onHelmet: boolean };
    nameplate: { show: boolean; color: ColorRef };
  };
  pants: { color: ColorRef; stripe: { style: string; colors: ColorRef[] } };
  socks: { color: ColorRef; stripe: { style: string; colors: ColorRef[] } };
  cleats: ColorRef;
  gloves: ColorRef;
  undershirt: ColorRef;
  visor: 'none' | 'clear' | 'smoke' | 'gold' | 'mirror';
}

export type UniformSet = 'home' | 'away' | 'alternate';

export interface Logo {
  shape: string;
  fill: ColorRef;
  outline: ColorRef;
  outlineWidth: number;
  emblem: { kind: string; fill: ColorRef; outline: ColorRef; outlineWidth: number; size: number; x: number; y: number; rotation: number; flip: boolean };
  text: { value: string; font: string; style: 'straight' | 'arch' | 'slant'; fill: ColorRef; outline: ColorRef; outlineWidth: number; size: number; y: number };
}

export interface Stadium {
  name: string;
  capacity: number;
  roof: 'open' | 'dome' | 'retractable';
  seats: ColorRef;
  wall: ColorRef;
  turf: { color: string; pattern: 'solid' | 'stripes' | 'checker' | 'wide_stripes'; patternColor: string; stripeYards: number; lines: string };
  endZones: { fill: ColorRef; pattern: 'solid' | 'diagonal' | 'checker' | 'border'; patternColor: ColorRef; text1: string; text2: string; font: string; textColor: ColorRef; textOutline: ColorRef; logos: boolean };
  midfield: { kind: 'logo' | 'abbreviation' | 'nickname' | 'none'; size: number };
}

export interface TeamSpec {
  kind: 'team';
  version: number;
  id: string;
  city: string;
  nickname: string;
  abbreviation: string;
  founded: number;
  seed: number;
  notes: string;
  palette: Palette;
  logo: Logo;
  uniforms: Record<UniformSet, Uniform>;
  stadium: Stadium;
  /** Players: reserved for scouting and franchise play (empty for now). */
  roster: unknown[];
  extra?: Record<string, unknown>;
}

export interface SpecError {
  path: string;
  message: string;
}
