# kits/football: credits and licences

Everything here is free to ship in a public repo. Rebuild the player body with `tools/football/players.py` and the motion
set with `node tools/football/motions.mjs`.

## MakeHuman (CC0), https://www.makehumancommunity.org
- `assets/players/body.gltf/.bin` and `body.morphs.*`: the MakeHuman base mesh, its targets (shape and the morph set),
  MakeHuman's standard rig (MPFB's `rigs/standard` file: bone names and layout only) and its weights, from the MPFB2 data (github.com/makehumancommunity/mpfb2, commit d9648f3, assets CC0),
  read as data; no MakeHuman or MPFB code runs. The morph set also carries MakeHuman's head, face, eye, nose, mouth and
  ear targets and three face blends made from its ethnic macro targets (same data, same licence). Built by `tools/football/build_player.py`, adapted from world_builder's
  `tools/street/build_human.py`.
- `assets/players/skin_light.webp`, `skin_medium.webp`, `skin_dark.webp`, `skin_normal.webp`: MakeHuman system-asset
  skins (CC0; young caucasian, young asian and young african male), the 512 px copies world_builder ships in
  `public/street/people/` (walter, dandy, amos).

## Made here
Helmets, facemasks, chin straps, visors, caps (`helmet.js`), shoulder pads, jerseys, pants, socks, cleats and gloves
(shells over the body, `outfit.js` with `src/gear.js`), block numbers and the team atlases are procedural.

## Motion (made here)
`assets/players/motions.gltf/.bin/.json` is baked by `tools/football/motions.mjs` from data and code written in this
repo, with no capture data and nothing traced from any other source: keyed poses (`motion/keys.js`: stances, the throw,
handoffs, catches, the carrier's moves, blocks, rush moves, tackles, falls, getting up, celebrating) and gaits generated
from the ground speed (`motion/gait.js`: walk to sprint, burst, backpedal, QB drop, shuffles, block steps, pass set),
posed with joint angles and IK on the rig by `src/motion_author.js`. The engine's own work, owned outright.
Faces (`src/faces.js`, `src/face_render.js`): generated from seeds, modelled on no real person; skin layers, hair,
beards, brows and eyes are procedural.
