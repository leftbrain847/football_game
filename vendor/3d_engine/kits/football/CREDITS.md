# kits/football: credits and licences

Everything here is free to ship in a public repo. Rebuild the player body with `tools/football/players.py` and the motion
set with `node tools/football/motions.mjs`.

## MakeHuman (CC0), https://www.makehumancommunity.org
- `assets/players/body.gltf/.bin` and `body.morphs.*`: the MakeHuman base mesh, its targets (shape and the morph set),
  MakeHuman's standard rig (MPFB's `rigs/standard` file: bone names and layout only) and its weights, from the MPFB2 data (github.com/makehumancommunity/mpfb2, commit d9648f3, assets CC0),
  read as data; no MakeHuman or MPFB code runs. The morph set also carries MakeHuman's head, face, eye, nose, mouth and
  ear targets and three face blends made from its ethnic macro targets (same data, same licence). Built by `tools/football/build_player.py`, adapted from world_builder's
  `tools/street/build_human.py`.
- `assets/players/body.morphs_full.*` (the optional set the close-up lab loads; games need not ship it): the rest of
  the targets the character controls name, from the same MPFB2 data (torso, arm, hand, leg and foot targets; age,
  gender, proportions and breast macros as plain deltas), an elf-tip ear shape made here from MakeHuman's pointed-ear
  target, and six MakeHuman community targets, each CC0 per the community asset-pack listing
  (static.makehumancommunity.org, asset packs `animal01` and `ears01`, downloaded there as `animal01_cc0.zip` and
  `ears01_cc0.zip`):

  | target | author | pack | licence |
  | --- | --- | --- | --- |
  | `animal/culturalibre_faun_face` | culturalibre | animal01 | CC0 |
  | `animal/elvs_piggy_nose1` | Elvaerwyn | animal01 | CC0 |
  | `animal/jaldmic_donkey_head` | JALdMIC | animal01 | CC0 |
  | `animal/jaldmic_equinus_headv2` | JALdMIC | animal01 | CC0 |
  | `animal/titleknown_catgirl_ears` | titleknown | animal01 | CC0 |
  | `ears/elvs_flap_ears_1` | Elvaerwyn | ears01 | CC0 |

  The packs' own download host was not reachable from the build sandbox, so `players.py fetch` reads these six files
  from a mirror of those packs, github.com/slyedoc/bevy_make_human at commit 6d66520 (its README: assets from the
  MakeHuman community packs and MPFB2, CC0), each checked against a pinned sha256.
- `assets/players/skin_light.webp`, `skin_medium.webp`, `skin_dark.webp`, `skin_normal.webp`: MakeHuman system-asset
  skins (CC0; young caucasian, young asian and young african male), the 512 px copies world_builder ships in
  `public/street/people/` (walter, dandy, amos).

## Made here
Helmets, facemasks, chin straps, visors, caps (`helmet.js`), shoulder pads, jerseys, pants, socks, cleats and gloves
(shells over the body, `outfit.js` with `src/gear.js`), block numbers and the team atlases are procedural.

## Motion capture: CMU Graphics Lab Motion Capture Database, http://mocap.cs.cmu.edu
The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

CMU's terms (its FAQ): "The motion capture data may be copied, modified, or redistributed without permission";
commercial use is allowed. Read as BVH from github.com/una-dinosauria/cmu-mocap (commit 09a07f5), retargeted onto the
player rig and cleaned up (in place, loops closed, feet locked and grounded) by `tools/football/capture.py`, staged in
`tools/football/capture/` and baked into `assets/players/motions.*` by `tools/football/motions.mjs`. Trials 141_* and
143_* were captured at 60 fps (their BVH says 120) and are read at 60.

| clip | CMU trial | seconds into the take | what |
| --- | --- | --- | --- |
| `walk` | 35_01 | 1.083-2.200 (one cycle) | walk, 1.3 m/s |
| `jog` | 35_18 | 0.133-0.917 (one cycle) | run/jog, 3.16 m/s |
| `run` | 127_07 | 0.500-1.183 (one cycle) | run, 4.6 m/s |
| `shuffle_left` | 78_30 | 1.600-2.000 (one cycle) | basketball defensive slide to the left, 2.9 m/s |
| `shuffle_right` | 78_30 | 1.600-2.000 (one cycle), mirrored | the same slide, mirrored |
| `cut` | 127_11 | 0.45-1.30 | run, plant, cut about 50 degrees left |
| `juke` | 127_13 | 0.20-1.25 | run side step left |
| `fall` | 90_18 | 0.60-1.75 | rug-pull fall, down on the chest |
| `getup` | 140_01 | 1.00-4.40 | get up face down |
| `getup_back` | 140_08 | 1.20-5.60 | get up from the back |
| `stumble` | 104_13 | 0.90-2.30, mirrored | stumble walk: lurch and recover (a broken tackle); its travel kept for the root |

## Motion (made here)
The rest of `assets/players/motions.gltf/.bin/.json` is written in this repo: keyed poses (`motion/keys.js`: stances,
the throw, handoffs, catches, the spin, stiff-arm, truck, hurdle, slide, blocks, rush moves, tackles and the dive,
celebrating, idle) and gaits generated from the ground speed (`motion/gait.js`: sprint, burst, backpedal, QB drop, block
steps, pass set), posed with joint angles and IK on the rig by `src/motion_author.js`.
Contact (`motion/contact.js`) is keyed here too: the trucked defender, the tacklers (head-on, from either side, from behind, the shoestring
dive, the miss), the falls to the side and forward, and the blocks (locked up, the shove); every grabbing hand is solved
against the other player's clip at bake time. No CMU take has a tackle or a block in it.
Faces (`src/faces.js`, `src/face_render.js`): generated from seeds, modelled on no real person; skin layers, hair,
beards, brows and eyes are procedural.
