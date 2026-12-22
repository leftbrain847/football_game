/**
 * "Save video" (issue #241 item 9: clip export of one snap or a whole reel, no cap): the pure parts. The config, which
 * container this browser can record, the file's name, and the export's states. The recording itself is export.ts.
 */
export type VideoShape = 'portrait' | 'landscape';

export const VIDEO = {
  shapes: {
    portrait: { w: 720, h: 1280, label: 'Vertical 9:16' },
    landscape: { w: 1280, h: 720, label: 'Landscape 16:9' },
  } as Record<VideoShape, { w: number; h: number; label: string }>,
  shape: 'portrait' as VideoShape,
  fps: 30,
  bitsPerSecond: 6_000_000,
  /** Tried in this order: mp4 where the browser records it (iPhone Safari), else webm. */
  types: ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
  /** A recording waits this long at most for the real players (then the stand-ins are filmed), ms. */
  kitWaitMs: 60_000,
  /** The caption band drawn into the picture. */
  caption: { game: 'Football', font: 'system-ui, -apple-system, sans-serif', size: 26, pad: 20, lines: 3 },
};

export const VIDEO_WORDS = {
  button: 'Save video',
  reelButton: 'Save video of the reel',
  title: 'Save video',
  record: 'Record',
  cancel: 'Cancel',
  share: 'Share…',
  download: 'Download',
  done: 'Done',
  unsupported: 'This browser can\'t record video from the game, so there is nothing to save. A newer browser can.',
  note: 'The replay plays once while it is recorded. Keep this screen open.',
  progress: (i: number, n: number): string => (n > 1 ? `Recording snap ${i} of ${n}…` : 'Recording…'),
  ready: (mb: string, ext: string): string => `Your video is ready (${ext}, ${mb} MB).`,
  failed: 'The video couldn\'t be recorded',
  skipped: (n: number): string => `${n} ${n === 1 ? 'snap' : 'snaps'} won't replay on this version and ${n === 1 ? 'was' : 'were'} left out.`,
};

/** The first container the browser says it records, or null (no recording here). */
export function pickMime(supported: ((type: string) => boolean) | null, types: readonly string[] = VIDEO.types): string | null {
  if (!supported) return null;
  return types.find((t) => { try { return supported(t); } catch { return false; } }) ?? null;
}

export const extensionOf = (mime: string): 'mp4' | 'webm' => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');

/** A safe file name from a reel's name or a snap's caption. */
export function videoName(words: string, mime: string): string {
  const slug = words.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60).replace(/_+$/, '');
  return `${slug || 'football'}.${extensionOf(mime)}`;
}

/** Text broken into at most `lines` lines that fit `width` (`measure`: a string's width), the last one cut with "…". */
export function wrap(text: string, width: number, measure: (s: string) => number, lines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  if (out.length <= lines && out.every((l) => measure(l) <= width)) return out;
  const kept = out.slice(0, lines);
  let last = kept[kept.length - 1] ?? '';
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1);
  kept[kept.length - 1] = `${last}…`;
  return kept;
}

export type ExportState =
  | { k: 'idle' }
  | { k: 'recording'; at: number; of: number }
  | { k: 'finishing' }
  | { k: 'ready' }
  | { k: 'cancelled' }
  | { k: 'failed'; why: string };

export type ExportEvent =
  | { e: 'start'; of: number }
  | { e: 'snapEnd' }
  | { e: 'file' }
  | { e: 'cancel' }
  | { e: 'fail'; why: string };

/** The export's next state. A finished, cancelled or failed export ignores what arrives late. */
export function exportStep(s: ExportState, ev: ExportEvent): ExportState {
  if (s.k === 'cancelled' || s.k === 'failed' || s.k === 'ready') return s;
  switch (ev.e) {
    case 'start': return s.k === 'idle' && ev.of > 0 ? { k: 'recording', at: 1, of: ev.of } : s;
    case 'snapEnd': return s.k !== 'recording' ? s : s.at >= s.of ? { k: 'finishing' } : { ...s, at: s.at + 1 };
    case 'file': return s.k === 'finishing' ? { k: 'ready' } : s;
    case 'cancel': return { k: 'cancelled' };
    case 'fail': return { k: 'failed', why: ev.why };
  }
}
