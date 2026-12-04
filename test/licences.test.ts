import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { buildNotices, identify, jsLiteral, POLICY, readPackage, ROOT, thirdPartyNotices } from '../licences/notices.mjs';
import { filesContaining, fixtureRoot, joinPath as join } from '../licences/testing.mjs';
import { NOTICES_TEXT, noticesBuilt, reflow } from '../src/client/notices_text';

const MIT = (who: string): string => `MIT License\n\nCopyright (c) 2024 ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal in the Software without restriction.\n\n`
  + 'The above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n';
const BSD3 = 'Copyright (c) 2024 Someone\n\nRedistribution and use in source and binary forms, with or without modification, are permitted provided that '
  + 'the following conditions are met:\n1. Redistributions of source code must retain the above copyright notice.\n2. Redistributions in binary form must '
  + 'reproduce the above copyright notice.\n3. Neither the name of the copyright holder may be used to endorse or promote products derived from this software.\n';
const APACHE = 'Apache License\nVersion 2.0, January 2004\nhttp://www.apache.org/licenses/\n\nTERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION\n';
const GPL = 'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n';

// Fixture packages, written to a temp node_modules so the gate reads them exactly as it reads real ones.
const fx = fixtureRoot();
const { root } = fx;
afterAll(fx.remove);
const fixture = fx.add;
const gate = (id: string) => buildNotices([id], { root, title: 'Test' });

describe('licence gate (fixture packages)', () => {
  it('passes an MIT package and copies its licence text, copyright line included', () => {
    const n = gate(fixture('ok-mit', { license: 'MIT' }, { LICENSE: MIT('Ok Mit Authors') }));
    expect(n.problems).toEqual([]);
    expect(n.packages).toEqual([{ name: 'ok-mit', version: '1.0.0', licence: 'MIT' }]);
    expect(n.text).toContain('Copyright (c) 2024 Ok Mit Authors');
  });

  it('passes Apache-2.0 and includes its NOTICE file', () => {
    const n = gate(fixture('@scope/ok-apache', { license: 'Apache-2.0' }, { LICENSE: APACHE, NOTICE: 'Ok Apache\nCopyright 2024 The Ok Apache Project' }));
    expect(n.problems).toEqual([]);
    expect(n.text).toContain('@scope/ok-apache 1.0.0');
    expect(n.text).toContain('Copyright 2024 The Ok Apache Project');
  });

  it('takes an allowed alternative of an OR expression when its text is there', () => {
    const n = gate(fixture('dual', { license: '(MIT OR Apache-2.0)' }, { 'LICENSE-MIT': MIT('Dual') }));
    expect(n.problems).toEqual([]);
    expect(n.packages[0]?.licence).toBe('MIT');
  });

  it.each([
    ['gpl', { license: 'GPL-3.0-only' }, { LICENSE: GPL }, /not on the allowlist/],
    ['no-field', {}, { LICENSE: MIT('X') }, /declares no licence/],
    ['unlicensed', { license: 'UNLICENSED' }, { LICENSE: 'All rights reserved.' }, /not an open-source licence id/],
    ['no-file', { license: 'MIT' }, {}, /no LICENSE\/COPYING file/],
    ['mismatch', { license: 'MIT' }, { LICENSE: BSD3 }, /declares MIT but its licence text reads as BSD-3-Clause/],
    ['unknown-text', { license: 'ISC' }, { LICENSE: 'You may do some things.' }, /matches no known licence/],
    ['no-copyright', { license: 'MIT' }, { LICENSE: MIT('X').replace(/Copyright.*\n/, '') }, /needs a copyright line/],
    ['red-flag', { license: 'MIT' }, { LICENSE: `${MIT('X')}\nParts are under the GNU General Public License.` }, /mentions "gnu general public license"/],
    ['with-exception', { license: 'Apache-2.0 WITH LLVM-exception' }, { LICENSE: APACHE }, /too complex/],
  ])('fails %s', (name, pkg, files, why) => {
    const n = gate(fixture(name, pkg, files));
    expect(n.problems.join('\n')).toMatch(why);
  });

  it('fails code from outside the repo and node_modules, and unknown virtual modules', () => {
    expect(buildNotices(['/somewhere/else/x.js'], { root }).problems[0]).toMatch(/outside this repo/);
    expect(buildNotices(['\0some-plugin/helper.js'], { root }).problems[0]).toMatch(/outside this repo/);
  });

  it('the build plugin fails the build with every problem listed', () => {
    const id = fixture('bad-build', { license: 'GPL-2.0' }, { COPYING: GPL });
    const plugin = thirdPartyNotices({ root, title: 'Test' });
    const ctx = { error: (m: string) => { throw new Error(m); }, emitFile: () => '' };
    const bundle = { 'a.js': { type: 'chunk', code: '', modules: { [id]: { renderedLength: 10 } } } };
    expect(() => (plugin.generateBundle as unknown as (this: typeof ctx, o: unknown, b: unknown) => void).call(ctx, {}, bundle))
      .toThrow(/Licence gate failed: 2 problems[\s\S]*bad-build@1\.0\.0: licence "GPL-2\.0" is not on the allowlist/);
  });

  it('identifies the allowlisted licences by their text', () => {
    expect(identify(MIT('X'))).toEqual(['MIT']);
    expect(identify(BSD3)).toEqual(['BSD-3-Clause']);
    expect(identify(BSD3.replace(/3\. Neither[^\n]*\n/, ''))).toEqual(['BSD-2-Clause']);
    expect(identify(APACHE)).toEqual(['Apache-2.0']);
    expect(identify(GPL)).toEqual([]);
    expect(identify(readFileSync(join(ROOT, 'src', 'client', 'fonts', 'Inter-OFL.txt'), 'utf8'))).toEqual(['OFL-1.1']);
  });
});

describe('notices for this repo', () => {
  const three = join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');

  it('three ships under MIT with its copyright line in the notices', () => {
    const n = buildNotices([three, join(ROOT, 'src', 'client', 'menu.ts')], { title: 'Football Game' });
    expect(n.problems).toEqual([]);
    expect(n.packages).toEqual([{ name: 'three', version: readPackage(join(ROOT, 'node_modules', 'three')).version, licence: 'MIT' }]);
    expect(n.text).toMatch(/^three 0\.\d+\.\d+\nLicence: MIT$/m);
    expect(n.text).toMatch(/Copyright © \d{4}-\d{4} three\.js authors/);
    expect(n.text).toContain('Permission is hereby granted, free of charge');
  });

  it('lists vendored 3d_engine and platform code as first-party, with their version', () => {
    const n = buildNotices([join(ROOT, 'vendor', '3d_engine', 'index.js'), join(ROOT, 'platform', 'client-sdk', 'src', 'index.ts')]);
    expect(n.problems).toEqual([]);
    expect(n.packages).toEqual([]);
    expect(n.firstParty).toEqual(['3d_engine', 'app_builder platform']);
    expect(n.text).toMatch(/^3d_engine \(version \d+\.\d+\.\d+, commit [0-9a-f]+\)$/m);
  });

  it('the Inter font ships under OFL-1.1 with its copyright line and full licence text in the notices', () => {
    const n = buildNotices([], { title: 'Football Game' });
    expect(n.problems).toEqual([]);
    expect(n.assets).toEqual(['Inter']);
    expect(n.text).toMatch(/^  - Inter: OFL-1\.1$/m);
    expect(n.text).toMatch(/^Inter \(font\)\nLicence: OFL-1\.1$/m);
    expect(n.text).toContain('Copyright 2016 The Inter Project Authors');
    expect(n.text).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  it('a font is gated like a package: a licence off the allowlist, or text that does not match it, fails', () => {
    const asset = { name: 'Inter', files: 'src/client/fonts/', licence: 'OFL-1.1', licenceFile: 'src/client/fonts/Inter-OFL.txt' };
    const off = buildNotices([], { policy: { ...POLICY, allow: POLICY.allow.filter((a) => a !== 'OFL-1.1'), assets: [asset] } });
    expect(off.problems.join('\n')).toMatch(/Inter@font: licence "OFL-1\.1" is not on the allowlist/);
    const wrong = buildNotices([], { policy: { ...POLICY, assets: [{ ...asset, licence: 'MIT' }] } });
    expect(wrong.problems.join('\n')).toMatch(/Inter@font: declares MIT but its licence text reads as OFL-1\.1/);
    const missing = buildNotices([], { policy: { ...POLICY, assets: [{ ...asset, licenceFile: 'src/client/fonts/none.txt' }] } });
    expect(missing.problems.length).toBeGreaterThan(0);
  });

  it("vite's runtime helpers count as vite (its own MIT only, not its build-time deps)", () => {
    const n = buildNotices(['\0vite/preload-helper.js']);
    expect(n.problems).toEqual([]);
    expect(n.packages[0]).toMatchObject({ name: 'vite', licence: 'MIT' });
    expect(n.text).toContain('VoidZero Inc. and Vite contributors');
    expect(n.text).not.toContain('Licenses of bundled dependencies');
  });

  it('the build emits the notices and puts them into the bundle in place of the placeholder', () => {
    const plugin = thirdPartyNotices({ title: 'Football Game', target: 'test' });
    const emitted: { fileName: string; source: string }[] = [];
    const ctx = { error: (m: string) => { throw new Error(m); }, emitFile: (f: { fileName: string; source: string }) => { emitted.push(f); return ''; } };
    const chunk = { type: 'chunk', code: `const t=${JSON.stringify(NOTICES_TEXT)};`, modules: { [three]: { renderedLength: 10 } } };
    (plugin.generateBundle as unknown as (this: typeof ctx, o: unknown, b: unknown) => void).call(ctx, {}, { 'a.js': chunk });
    expect(emitted.map((f) => f.fileName)).toEqual([POLICY.output]);
    expect(chunk.code).not.toContain(POLICY.placeholder);
    const shown = new Function(`${chunk.code} return t;`)() as string;
    expect(shown).toBe(emitted[0]?.source);
    expect(noticesBuilt(shown)).toBe(true);
    expect(shown).toContain('three.js authors');
  });

  it('embeds text without URL-shaped strings or a closing script tag, and unchanged', () => {
    const text = 'See https://example.org/x </script> <!--   done';
    const lit = jsLiteral(text);
    expect(lit).not.toMatch(/:\/\/|<\/script|<!--/);
    expect(new Function(`return ${lit};`)()).toBe(text);
  });

  it('the client writes the placeholder exactly once, and treats it as "not built"', () => {
    expect(NOTICES_TEXT).toBe(POLICY.placeholder);
    expect(noticesBuilt(NOTICES_TEXT)).toBe(false);
    expect(filesContaining(ROOT, 'src', POLICY.placeholder)).toEqual(['src/client/notices_text.ts']);
  });

  it('reflows hard-wrapped paragraphs for the phone screen, keeping every word and the list items', () => {
    const text = 'three 0.160.0\nLicence: MIT\n====\n\nThe MIT License\nCopyright (c) 2024 X\n\nPermission is hereby\ngranted, free.\n\nConditions:\n1. Keep this\nnotice.\n2. Keep that.';
    expect(reflow(text)).toBe('three 0.160.0\nLicence: MIT\n====\n\nThe MIT License\nCopyright (c) 2024 X\n\nPermission is hereby granted, free.\n\nConditions:\n1. Keep this notice.\n2. Keep that.');
    expect(reflow(text).split(/\s+/)).toEqual(text.split(/\s+/));
  });
});
