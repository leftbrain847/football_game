# A carrier learns from his own moves

J (2026-12-29): "Let's just do backs learning from their own moves." Carriers stopped reading their own record when the choice by expected points went on ([fourth switch-on](switch_on_4.md)). Engine switch `moves.ai.ev.record`; carriers the engine runs only, a person's moves are untouched.

- **What counts as his record:** each move he sends is marked 1 if it beat the man he aimed at, 0 if not, less the chance he was given (with anything a repeated or chained move loses already taken off: the review of #596 found a second juke on a carry was marked against the first one's odds). Points a play would mislead: trucks are thrown in the open field, so they look great whoever throws them. A win he was expected to have teaches nothing; a win nobody expected teaches a lot.
- **What it changes:** the odds he *gives himself* for that kind, by his average over or under, shrunk by `priorTries`. The points then decide as before. His real odds never move.
- **Where it lives:** `moveWon` in the engine's `DECISIONS`, appended last, so old records read the same. A decision record can now carry its own score; the league banks that instead of the play's EPA. The league's shared film (`src/league/shared_film.ts`) teaches it by position: what every carrier at his position has found is where a man starts from, and his own tries move him off it. The league's average is doubted by the same `priorTries`, so no second number.

## Measured: how much of a man's record is him

`LONG=1 GAMES=250 SEED=… npx vitest run test/league/own_moves_measure.test.ts`: each man's odd games against his even games. What the halves share is him; the rest is luck.

| kind (seeds 2027 and 11, 250 games each) | sent | won, points over the odds | spread between men (variance) |
| --- | --- | --- | --- |
| juke | 7,513 | −1.3, −0.9 | −0.0011 ± 0.0015, 0.0015 ± 0.0011 |
| stiff-arm | 11,845 | −1.2, −1.4 | 0.0007 ± 0.0008, 0.0003 ± 0.0007 |
| hurdle | 2,174 | −2.0, −1.7 | 0.0003 ± 0.0053, −0.0061 ± 0.0059 |
| truck | 951 | +4.2, +0.1 | −0.0019 ± 0.0092, −0.0075 ± 0.0095 |
| every kind | 22,811 | | −0.0005 ± 0.0009, −0.0003 ± 0.0008 |

- **In standard football there is no hidden talent to find.** A back who is good at trucks already has better odds, from his weight and ratings, and already trucks more. What is left over is luck, as far as 500 games can tell.
- **So `priorTries` is 250.** It is the most belief the numbers allow, not a tuned value: the luck in one try (variance about 0.23) over the largest real spread they leave room for (about 0.0009, two standard errors up).
- **What that means on the field:** a back 10 points over his odds on 100 stiff-arms rates himself 3 points better. Small in a season, real over a career.
- **What the league finds together is real, and that is where most of the learning is.** The odds he is given are a little off for everyone, kind by kind (stiff-arms and jukes about a point high, trucks the other way). In a changed world they can be far off: at 0.4x tackle force stiff-arms won 10 points less than given (5,600 of them). At 0.4x traction, 1.5x speed, 3x weight and a 35-yard field, every kind sent 100 times or more stayed within 5.
- The dial runs above and the table's last two rows are from before repeated moves were marked fairly.
- **Men differ more when weight counts 3x** (0.0052 ± 0.0033): there a man's own record can say something the odds don't.

After 60 games of film, the next 60 games played with and without it (seed 2027):

| | points | juke | spin | stiff-arm | truck | hurdle |
| --- | --- | --- | --- | --- | --- | --- |
| standard, no record | 41.6 | 13.4 | 0.5 | 22.5 | 1.9 | 4.4 |
| standard, records | 42.3 | 13.3 | 1.0 | 20.8 | 3.0 | 4.8 |
| tackle force 0.4x, no record | 108.9 | 14.0 | 1.1 | 95.3 | 0.0 | 8.8 |
| tackle force 0.4x, records | 111.6 | 20.3 | 5.9 | 85.0 | 0.6 | 10.1 |

Moves a game, both teams. In a group of one or two men a player's own tries count twice, once in his position's lesson and once as his own; it fades in any real group, and the older lessons do the same. The points differences are inside the noise of 60 games.

## No drop-off for a repeated move

J (2026-12-29): "I don't think their effectiveness should drop off at all." A move used again in a carry, or chained onto another, keeps its full odds and speed (`next.bc.chain`: `chance`, `repeatFactor`, `repeatFloor` 1, `repeatSlow` 0), a person's and the computer's alike. A league can still set a drop-off. Energy is untouched: each move costs 0.2 to 0.3 of it, a chained one 1.5 times that, and a move he cannot pay for in full works less: ten jukes 1.5 s apart all work in full, but mashed as fast as they come (0.7 s) the seventh is worth 84% and the eighth 38%.

The drop-off came in to stop juke mashing (12 to 17 yards a run on 2026-12-23). On today's contact physics that is gone without it (`test/realism/next/money`, 300 fresh snaps a row, Pro): the best juke habit goes from 6.8 to 7.9 yards a run, a mashed stiff-arm is 6.9, plain running 6.2.

The carrier's points table (`moves.ai.ev.value`) was measured with the drop-off on. Repeats were 5% of moves, so it was not measured again.

## Switched on together: pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `plays` | `de2d89b6a9f5c25c14878585a0914c59` | `6d8ad1d6c7b515a03397ae2e6a414199` |
| fingerprint `inputs` | `d869f0730337d3bd11cf0b194aa4c218` | `88a8a5094cad73a2275587675a636c54` |
| fingerprint `games` | `e2d07d5c590f7384da0d40480aa0e0d8` | `3268bad4bb850d0c1e6f9df50f5b8506` |
| fingerprint `long` | `9f8933237245ebb28f93365a5b92c725` | `e3d2701ebebb0364ac8227d1d1de7f4d` |
| stepper `standard 1` | `deceb33a81459213:8546`, log `4f12cb517e1db595:32229` | `0bffff4d8b4fbc75:8635`, log `e7bb50bd52123c9d:32229` |
| stepper `standard 2` | `dc4f66d3736e7d52:8781`, log `c5452bc728f90718:32067` | `198fe9850d69ab52:8991`, log `20b16073de07f2d1:32067` |
| stepper `standard 3` | `a5d5ddaec582a7f6:9151`, log `b9b6414bbb405728:31948` | `fbf0e24144b9fdde:9280`, log `7bcce2df48b8baca:31948` |
| stepper `standard full length` | `e31adccaad268729:16874`, log `e904d6f2e1b388eb:103918` | `5201b8391a9031b0:17191`, log `3d7d1ddad051bb1c:104189` |
| stepper `standard overtime` | `72f5e99cdbfda589:12354`, log `4a3577c157636ef9:39481` | `98dda496cd3a2f7f:12529`, log `3fcb94b531bec3ca:39481` |
| stepper `standard xfl + house rule` | `dfce9052986b46ef:12226`, log `0a81021f713d071a:41030` | `2a12566a72d9820e:12486`, log `fbe7c3bb295b6e7a:41030` |
| stepper `adaptive 0` | `1bdc89c3ec96b925:12115`, log `24f8ee2ab53f8186:37746` | `48136f205e1f942e:13974`, log `56c197115cfee95b:41056` |
| stepper `adaptive 1` | `1493b65464adc55a:16865`, log `69a53e291dd2ff89:50305` | `3eb192796982f2f3:15638`, log `537d5d574debbc09:45906` |
| stepper `adaptive 2` | `52a5b0bf2928cc80:11827`, log `3a7e93a19574ce4f:38019` | `ae3e37c88817c81d:13303`, log `0722ec0242c335c0:39840` |
| stepper `adaptive 3` | `c086c9b0c5a5bcc0:13173`, log `7a5a2ad5187c04c3:40195` | `d947bff216175334:13000`, log `99f01e5b0ca71b9c:39672` |
| stepper `adaptive injuries + rotation` | `0db94dbdbd16cc1b:19492`, log `77e85d56f560996d:53189` | `187b69cd50b717e3:23044`, log `29c03e5818b12c1f:62081` |
| stepper `standard kicks run back` | `65887a6ab1d13ee8:12512`, log `d19770c4c70ea339:56377` | `c44061c0c24f264b:12878`, log `cf8d986e95310fa9:55120` |

- **Same football until there is film**, but for repeated moves: with the new record left out of what is hashed, `plays`, `inputs` and the five standard stepper results without the Next features return to their old pins. (`inputs` steers a man, but its carriers' moves are the engine's own; a person's moves are never recorded.)
- **One side effect:** the engine stamp's first half moved, so each league fits its expected-points table afresh once, as after any engine change (`epRulesKey`).
- **Ablation:** both defaults back under the previous stamp returns every old value, 4 fingerprints and 12 stepper pairs.
- A saved season is played again with the learning off (`engineDefaults.ownMoves`); like any season from before an engine change, `checkEngine` asks first. The drop-off is a number, not a switch, and is not kept.
- **Three tests lost their case, not their point.** Their fixed game played out differently: `checks` moved to seed 77 (seed 78 no longer had a check at the line; 77 has two), `ad_plan` to `adaptive 2` (`adaptive 3` had 8 snaps to read, it needs more than 10), and `line_change` now plays the try when its first snap scores. No bar was lowered in them. A fourth, "a league with no rule calls no trick plays", was loosened to under 10% with J's OK in its own PR (#598): of ten small leagues, two now call a reverse unprompted by season 2 (1 of 787 calls, 13 of 782), none did before.
- **`league_run`'s setup is longer (about 17%) by its league's luck:** house-rule practice runs until the rule has paid 80 times, and in the new league laterals pay less often. Five other leagues took the same time either way.
