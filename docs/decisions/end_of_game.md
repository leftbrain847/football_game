# The end of a game: three rules that were wrong (2026-12-30)

Found by an audit that plays whole league games and checks every step (away run of 2026-12-29, lane B4). Built as switches, off; the pull request that turns them on is held for J by number.

| | What happened | How often | Switch |
| --- | --- | --- | --- |
| Overtime ended before the try | A touchdown that left you one or two behind lost the game on the spot, with no extra point | 16 of 268 overtime games | `clock.overtime.tryDecides` |
| The last chance punted away | Behind in overtime a team that gives the ball up has lost; computer teams punted | 8 punts in 118 overtimes with a 10-minute period | `specialTeams.fourthDown.overtimeLastBall` |
| A kickoff with no time left | A score as a half or the game ended was still kicked off, and the kick could be run back at 0:00 | common in short games; no touchdown at the end of a half in 1,600 | `clock.noKickAfterTime` |

With them on, the same audit games have none of the three. The counts are from one-minute quarters, which make overtime far more common than in a full game.

**Still so:** a kick run back for a touchdown in a league game gets no try, so behind by one after it in overtime still loses ([kick returns](kick_returns.md)). A playoff overtime period that runs out on the first possession with a lead ends the game (football plays on).

**Saved seasons:** a season's snapshot says how each stood (`engineDefaults`), and one from before replays with them off, on its own expected-points film (`NOT_THE_FILM`). A season under way when they go on says "off" while its later weeks play with them on, so an overtime game there may replay differently.

## Pins (old, new)

| Pin | Old | New |
| --- | --- | --- |
| fingerprint `long` | `e3d2701ebebb0364ac8227d1d1de7f4d` | `01b28f6e8c7d4a4ea72f848b1079f631` |
| stepper `adaptive 0`, result | `48136f205e1f942e:13974` | `126232a2c3d187c7:13670` |
| stepper `adaptive 0`, log | `56c197115cfee95b:41056` | `76ee9d75ca189402:41811` |
| stepper `adaptive 1`, result | `3eb192796982f2f3:15638` | `86e3da68a0e3e365:14204` |
| stepper `adaptive 1`, log | `537d5d574debbc09:45906` | `1d47feb50d3fe467:42897` |
| stepper `adaptive 2`, result | `ae3e37c88817c81d:13303` | `b8331153c651db44:17079` |
| stepper `adaptive 2`, log | `0722ec0242c335c0:39840` | `ed5bd036febcb3f2:49410` |
| stepper `adaptive 3`, result | `d947bff216175334:13000` | `cad3cf9b6487208c:13094` |
| stepper `adaptive 3`, log | `99f01e5b0ca71b9c:39672` | `66e7cce2a3f2bd56:41233` |
| stepper `adaptive injuries + rotation`, result | `187b69cd50b717e3:23044` | `c9ca077f09de9c4e:22857` |
| stepper `adaptive injuries + rotation`, log | `29c03e5818b12c1f:62081` | `7190a8e102e91aaf:57689` |

`plays`, `inputs`, `games`, the stamp and the seven standard stepper games stand. **Ablation:** the three defaults off returns every pin; the stepper's five move by `overtimeLastBall` alone (their league's first year had such a punt).
