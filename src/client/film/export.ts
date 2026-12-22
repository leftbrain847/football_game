/**
 * "Save video": each snap's 3D replay played once into its canvas and recorded, back to back into one file. The
 * replay's picture and a small caption (the game's name and the situation: the replay's own title is DOM and wouldn't
 * be in the picture) are drawn onto a second canvas, which MediaRecorder reads. Sharing needs a fresh tap, so the
 * finished file waits behind Share and Download. DOM only; the pure parts are video.ts.
 */
import type { ReplayReel } from '../../game/replay_reel';
import { DEFAULT_REPLAY_3D } from '../../game/replay_reel';
import type { TeamSpec } from '../../teams';
import { openReplay3d } from '../game/replay3d';
import { chip, sheet } from '../kit';
import { el } from '../ui';
import { exportStep, extensionOf, pickMime, VIDEO, VIDEO_WORDS, videoName, wrap, type ExportEvent, type ExportState, type VideoShape } from './video';
import './film.css';

export interface VideoClip {
  /** Makes the snap's reel; may throw (another engine version), and the clip is then left out. */
  reel: () => ReplayReel;
  home: TeamSpec;
  away: TeamSpec;
  caption: string;
}

/** The container this browser records, or null. */
export function recordingType(): string | null {
  const R = typeof MediaRecorder === 'undefined' ? null : MediaRecorder;
  const canvas = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  return R && canvas ? pickMime((t) => R.isTypeSupported(t)) : null;
}

function drawCaption(g: CanvasRenderingContext2D, w: number, h: number, caption: string): void {
  const C = VIDEO.caption;
  g.font = `600 ${C.size}px ${C.font}`;
  const lines = wrap(caption, w - 2 * C.pad, (s) => g.measureText(s).width, C.lines);
  const lh = Math.round(C.size * 1.3), top = h - (lines.length + 1) * lh - 2 * C.pad;
  g.fillStyle = 'rgba(6, 8, 12, 0.72)';
  g.fillRect(0, top, w, h - top);
  g.textBaseline = 'top';
  g.fillStyle = '#f5c542';
  g.fillText(C.game, C.pad, top + C.pad);
  g.fillStyle = '#ffffff';
  lines.forEach((l, i) => g.fillText(l, C.pad, top + C.pad + (i + 1) * lh));
}

/** Open the Save video sheet for these clips; `name` becomes the file's. */
export function openVideoExport(clips: readonly VideoClip[], name: string): void {
  const mime = recordingType();
  let state: ExportState = { k: 'idle' }, shape: VideoShape = VIDEO.shape;
  let closeReplay: (() => void) | null = null, recorder: MediaRecorder | null = null, stream: MediaStream | null = null;
  const to = (ev: ExportEvent): ExportState => (state = exportStep(state, ev));
  const stop = (): void => {
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* already stopped */ }
    for (const t of stream?.getTracks() ?? []) t.stop();
  };
  const cancel = (): void => {
    if (state.k !== 'recording' && state.k !== 'finishing') return;
    to({ e: 'cancel' });
    closeReplay?.();
    stop();
    bar?.remove();
  };
  let bar: HTMLElement | null = null;
  // The finished file's blob URL, let go when the sheet closes.
  let fileUrl: string | null = null;
  const s = sheet(VIDEO_WORDS.title, () => { cancel(); if (fileUrl) { const u = fileUrl; fileUrl = null; setTimeout(() => URL.revokeObjectURL(u), 1000); } });
  const say = (text: string): HTMLElement => el('p', { className: 'ui-note', text });
  if (!mime || !clips.length) { s.body.replaceChildren(say(VIDEO_WORDS.unsupported)); return; }

  const setup = (): void => {
    s.body.replaceChildren(
      el('div', { className: 'film-shapes' }, (Object.keys(VIDEO.shapes) as VideoShape[]).map((k) => chip(VIDEO.shapes[k].label, shape === k, () => { shape = k; setup(); }))),
      say(VIDEO_WORDS.note),
      el('button', { className: 'film-record', text: VIDEO_WORDS.record, onClick: record }),
    );
  };

  function record(): void {
    const { w, h } = VIDEO.shapes[shape];
    const canvas = el('canvas', {});
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d');
    const chunks: Blob[] = [];
    let skipped = 0;
    const fail = (why: string): void => {
      to({ e: 'fail', why });
      closeReplay?.();
      stop();
      bar?.remove();
      s.root.hidden = false;
      s.body.replaceChildren(say(`${VIDEO_WORDS.failed}: ${why}`));
    };
    if (!g) return fail('no 2D canvas');
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    try {
      stream = canvas.captureStream(VIDEO.fps);
      recorder = new MediaRecorder(stream, { mimeType: mime!, videoBitsPerSecond: VIDEO.bitsPerSecond });
    } catch (e) { return fail(e instanceof Error ? e.message : String(e)); }
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => fail('the recorder stopped');
    recorder.onstop = () => {
      if (state.k !== 'finishing') return;
      const blob = new Blob(chunks, { type: mime!.split(';')[0]! });
      if (!blob.size) return fail('the file came out empty');
      to({ e: 'file' });
      done(blob, skipped);
    };
    to({ e: 'start', of: clips.length });
    s.root.hidden = true;
    const status = el('p', { className: 'film-rec-status' });
    status.setAttribute('aria-live', 'polite');
    bar = el('div', { className: 'film-rec-bar' }, [status, el('button', { className: 'ghost', text: VIDEO_WORDS.cancel, onClick: () => { cancel(); s.close(); } })]);
    document.body.appendChild(bar);

    const next = (i: number): void => {
      if (state.k !== 'recording') return;
      const clip = clips[i]!;
      status.textContent = VIDEO_WORDS.progress(i + 1, clips.length);
      let ended = false;
      const after = (): void => {
        if (recorder?.state === 'recording') recorder.pause();
        closeReplay = null;
        if (to({ e: 'snapEnd' }).k === 'finishing') {
          bar?.remove();
          s.root.hidden = false;
          if (skipped === clips.length) return fail('no snap could be replayed');
          recorder?.stop();
          for (const t of stream?.getTracks() ?? []) t.stop();
        } else window.setTimeout(() => next(i + 1), 0);
      };
      try {
        const close = openReplay3d(clip.reel(), {
          home: clip.home, away: clip.away, title: clip.caption,
          config: { ...DEFAULT_REPLAY_3D, kitWaitMs: VIDEO.kitWaitMs },
          record: {
            shape,
            frame: (source) => {
              if (state.k !== 'recording' || !recorder) return;
              g.drawImage(source, 0, 0, w, h);
              drawCaption(g, w, h, clip.caption);
              if (recorder.state === 'inactive') recorder.start(1000);
              else if (recorder.state === 'paused') recorder.resume();
            },
            end: () => { ended = true; if (recorder?.state === 'recording') recorder.pause(); close(); },
          },
          // Closed before its end (Escape): the whole export stops.
          onClose: () => { if (ended) after(); else if (state.k === 'recording') { cancel(); s.close(); } },
        });
        closeReplay = close;
      } catch (e) {
        skipped++;
        console.warn('snap left out of the video', e);
        after();
      }
    };
    next(0);
  }

  function done(blob: Blob, skipped: number): void {
    const file = new File([blob], videoName(name, mime!), { type: blob.type });
    const url = (fileUrl = URL.createObjectURL(blob));
    // No preview player: the host's CSP (`media-src 'self'`) refuses a blob: video.
    const download = el('a', { className: 'ui-chip film-download', text: VIDEO_WORDS.download });
    download.href = url; download.download = file.name;
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    s.body.replaceChildren(
      say(VIDEO_WORDS.ready((blob.size / 1_000_000).toFixed(1), extensionOf(mime!))),
      ...(skipped ? [say(VIDEO_WORDS.skipped(skipped))] : []),
      el('div', { className: 'film-actions' }, [
        ...(canShare ? [el('button', { className: 'film-share', text: VIDEO_WORDS.share, onClick: () => { void navigator.share({ files: [file] }).catch(() => { /* closed the share sheet: Download is still there */ }); } })] : []),
        download,
      ]),
    );
  }

  setup();
}
