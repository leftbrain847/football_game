# MN: man coverage and routes

- 20:39 armed: skill loaded, repo confirmed, orders read (MN owns man hooks in `coverageDefense.ts`; CV owns zone hooks). Item 15 started.
- 20:55 item 15 built on mn-press_trail; item 16 parts built on mn-route_breaks and mn-adjust_routes.
- 21:20 #433 reviewed (pass), reworked to merge with #428 and to leave off coverage as it was. Rubs built on mn-legal_rubs. `mn-all` holds the lane's parts merged, for IN.
- For AN: a `press` event (`jammed`, `draw`, `beaten`) marks hands on at the line; no clip yet. For RD: on a portrait phone wide receivers are off screen before the snap, so their press can't be seen.
- 21:50 item 16 (breaks, stems, sitting in zone, running from man, scramble drill) gathered on mn-sharper_routes; its PR opens when #433 merges, to spare CI. Recovery speed and rubs follow in one more.

## Questions
- 23:50 | item 16 reviewed again at f07cf2bb: pass with nits, fixed. Open: quarters with `next.mn` and `next.cv` both on is soft on rollouts (7.1 yards a snap). Once #481 and item 16 are both in: `plasterOn` returns `null` when `next.cv` and its plaster are on (measured: 4.6). `plasterBall` stays.
