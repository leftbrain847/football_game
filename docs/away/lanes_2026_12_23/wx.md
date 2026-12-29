# Lane WX: conditions (weather, stamina, flags)

- 20:45 | armed. Item 29 as three PRs, in order: weather, stamina, flags. Each its own switch key inside the `wx` slot.
- 21:17 | weather: PR #448 open (reviewed: six small findings, five fixed). Stamina and flags are being built on `wx-stamina` and `wx-flags`.
- 21:43 | weather: the review's fixes, and a line that `league_game.test.ts` pins put back; CI started again.
- 22:09 | stamina built and reviewed (pass with nits, all fixed). Its PR opens when #448 merges: no stacking.
- 22:09 | flags built; the first review failed it (it could give back your own touchdown, ignored the clock); fixed, second review next.

## Questions for J

- Holding far downfield walks off from the previous spot; the pros use the spot of the foul. Recommend: keep the simple rule. Default taken: previous spot.
- Tired men: should a simmed drive tire anyone? Recommend: no, it is short of what you see. Default taken: no.
