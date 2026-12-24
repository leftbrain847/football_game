# Lane OL log (Football Next 0.0.01, 2026-12-23, times ET)

- 20:35 | armed. Two chats were started on this lane; the guide split it: this one kept OL (item 11, chips), the other became OL2 (item 12).
- 20:43 | found on the way: in today's game drifting back in the pocket helps the passer and stepping up gets him sacked.
- 21:46 | #437 merged: a pocket with a shape (item 11).
- 22:59 | #464 merged (opened 22:00): chips (stretch item), blitz pickup (TQ's money play: a linebacker steered at the passer), retune. First review failed it (a faked blitz was chased up to 11 yd downfield), second passed it with notes.
- 22:15 | `ol-for_all_features` for lane IN: this lane on top of everything, then OL2's rush plan with it (22:40).
- 22:35 | sixth man: six come, five block, the back takes the last one. Review: pass with notes, fixed.
- 22:47 | a scripted person at quarterback was down on 6 of 9 dropbacks on the combined page. The rush clock for a person had doubled while AI v AI sacks looked right. Retuned for a person; AI sacks held with `edge.feelYds`.
- Told lane DU and PD (#450): four `du_pad` tests fail on in-all_features since the dive fix.

## Questions for J
- Is the pocket too kind or too hard? Default taken: with every feature on, holding the ball gets you sacked by 3 s on 25% of snaps and by 4 s on 39% (today 19% and 41%). Dials: `edgeShedFactor` and `inside.shedFactor` in `engine/src/config/next/ol.ts`.
- With the back blocking a sixth rusher, slow calls (four verticals) mostly fail against an all-out blitz. Default taken: leave it; quick throws beat it.
