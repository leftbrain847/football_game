/**
 * Tests run the same code faster (docs/decisions/faster_checks.md). Vitest rewrites every imported name into a lookup on
 * the other file's exports object, and Node keeps that object in its slow form, so the engine's inner loops spent about
 * a quarter of their time looking up names. An object that has been used as a prototype is one Node can make quick to
 * read (files that only pass on other files' names mostly stay slow): each file, once run, uses its own exports as one
 * and throws the result away. The exports themselves are not touched:
 * the same names, the same live values, and a test can still replace one. Tests only: `serve` leaves the builds alone,
 * and VITEST the dev server.
 */
import type { Plugin } from 'vite';

/** The lines added after a file's own (on lines of their own, so an error still points at the right one). */
const READ_ONCE = '\n;if (typeof __vite_ssr_exports__ === \'object\') { const reader = Object.create(__vite_ssr_exports__); for (let i = 0; i < 10; i++) void reader.not_an_export; }\n';

export const fastTestModules = (testing = !!process.env.VITEST): Plugin => ({
  name: 'fast-test-modules',
  enforce: 'post',
  apply: (_config, env) => testing && env.command === 'serve',
  transform: (code, id) => (/\.ts$/.test(id) && !id.includes('/node_modules/') ? { code: code + READ_ONCE, map: null } : null),
});
