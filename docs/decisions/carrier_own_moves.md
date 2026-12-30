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
