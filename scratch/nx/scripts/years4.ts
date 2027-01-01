import { readFileSync, existsSync } from 'node:fs';
import { deepMerge } from '../../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG } from '../../../src/league';
import { DEFAULT_MATRIX_CONFIG } from '../../../src/league/learning/matrix/config';
import { matrixSummer } from '../../../src/league/learning/matrix';
import { fullLearning } from '../../../src/league/learning/config';
import { patternId } from '../../../src/league/learning/matrix/find';
const dir = process.argv[2]!, salt = Number(process.argv[3] ?? 0), cfg = deepMerge({ ...DEFAULT_MATRIX_CONFIG, offense: true } as any, JSON.parse(process.argv[4] ?? '{}')) as any;
let kept: any = {};
for (let y = 1; y <= 10; y++) {
  if (!existsSync(`${dir}/y${y}.json`)) break;
  const j = JSON.parse(readFileSync(`${dir}/y${y}.json`, 'utf8')), t = Date.now();
  j.franchise.seed += salt;
  const s: any = matrixSummer({ ...j.adapt, ...kept }, { world: { franchise: { ...j.franchise, extra: { ...j.franchise.extra, sandbox: { learning: { system: 'new', film: { enabled: false } } } } }, rules: {} } as any, tape: j.tape, year: y + 1, game: DEFAULT_LEAGUE_SIM_CONFIG.game, config: fullLearning({ system: 'new' }) }, cfg);
  require('fs').writeFileSync(process.env.OUT + '/y' + (y + 1) + '.json', JSON.stringify(s.matrix.table)); kept = { matrix: s.matrix, matrixFilm: s.matrixFilm }; const T = s.matrix.table;
  console.log(`${dir.slice(-4)} y${y} plays ${Object.keys(T.plays).length} snaps ${T.made.snaps} ${((Date.now() - t) / 1000).toFixed(0)}s film ${(JSON.stringify(s.matrixFilm).length / 1024).toFixed(0)}KB table ${(JSON.stringify(s.matrix).length / 1024).toFixed(0)}KB`);
  for (const f of T.findings) if (f.year === y + 1) console.log(`    ${f.real ? 'REAL' : '    '} ${patternId(f.pattern)} [${f.plays.length}] ${f.flagged.gap.toFixed(2)}±${f.flagged.error.toFixed(2)} fresh ${f.confirmed.gap.toFixed(2)}±${f.confirmed.error.toFixed(2)} (${f.confirmed.tries})${f.answer ? ` answer ${f.answer.call} ${f.answer.gap.gap.toFixed(2)}±${f.answer.gap.error.toFixed(2)}` : ''}`);
}
