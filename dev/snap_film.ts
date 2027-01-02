/** Dev-only page (never built into the app): the film of one snap, at /football-game/dev/snap_film.html?play=stick&seed=2. */
import { applyPresnapInputs, createPlay, resolveConfig, slotsOf, step, DEFAULT_GAME_CONFIG } from '../engine/src';
import { filmCard } from '../src/client/game/snap_film';
import { engineLayers } from '../src/game/learned/mode';
import { SnapFilm } from '../src/game/learned/record';
import '../src/client/game/learned_run.css';

const q = new URLSearchParams(location.search), config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers()), sit = { down: 1, distance: 10, yardsToGoal: 60 };
let s = applyPresnapInputs(createPlay(config, { ...sit, seed: Number(q.get('seed') ?? 2) }), [{ type: 'callPlay', playId: q.get('play') ?? 'stick' }], config).state;
const film = new SnapFilm(config, sit), slots = slotsOf(s), names = Object.fromEntries(s.disks.map((d) => [d.id, slots[d.id] ?? d.role]));
s = step(s, [{ type: 'snap' }], config);
while (s.phase !== 'resolved') { film.see(s); s = step(s, [], config); }
film.see(s);
const root = document.createElement('div');
root.className = 'lo-panel';
root.style.maxHeight = 'none';
root.appendChild(filmCard(film, { names }));
document.getElementById('app')!.appendChild(root);
