# MN: man coverage and routes

- 20:39 armed: skill loaded, repo confirmed, orders read (MN owns man hooks in `coverageDefense.ts`; CV owns zone hooks). Item 15 started.
- 20:55 item 15 built on mn-press_trail; item 16 parts built on mn-route_breaks and mn-adjust_routes.
- 21:20 #433 reviewed (pass), reworked to merge with #428 and to leave off coverage as it was. Rubs built on mn-legal_rubs. `mn-all` holds the lane's parts merged, for IN.
- For AN: a `press` event (`jammed`, `draw`, `beaten`) marks hands on at the line; no clip yet. For RD: on a portrait phone wide receivers are off screen before the snap, so their press can't be seen.
- 21:50 item 16 (breaks, stems, sitting in zone, running from man, scramble drill) gathered on mn-sharper_routes; its PR opens when #433 merges, to spare CI. Recovery speed and rubs follow in one more.
- 22:40 mn-for_all_features pushed for IN: press, breaks, adjusting receivers, rubs, recovery on the gathered build; 382 next tests and the fuzz pass there. With everything on, passes gain 5.0 yds in man with MN and 5.6 without it; Cover 1 4.7 and 5.0; Cover 2 4.0 and 5.4; Cover 3 4.9 and 3.8.
- 22:48 review: sharper routes pass with nits (fixed); rubs and recovery failed once (a defender in front of his man ran past the ball), fixed, then passed.
- Found for other lanes: `defense.ballBreak.arrive` makes defenders wait where a deep ball lands (zone still does); zones that match cost about 6 yds a throw against a deep first read (both on #445).
- 23:50 item 16 reviewed again at f07cf2bb: pass with nits, fixed. Open: quarters with `next.mn` and `next.cv` both on is soft on rollouts (7.1 yards a snap). Once #481 and item 16 are both in: `plasterOn` returns `null` when `next.cv` and its plaster are on (measured: 4.6). `plasterBall` stays.

## Questions
- Q-MN1: should the scramble drill help you as much as it does? Rolling out and tapping gains about 4 to 5 yds on average against 3 to 4 with it off, at best about 13 (the boot). Recommended and taken: yes, with the defense's answer on; you gave up the pocket for it.
