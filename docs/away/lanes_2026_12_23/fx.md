# Lane FX (field effects)

- 21:03 to 22:36 | the chat could not start: the account was at its running-session limit.
- 22:36 | workspace up, rules and orders read, item 37 started on `fx-field_effects`.
- 22:40 | 3D_engine #351 opened: `kits/football/turf_fx.js`. CI red twice over for one cause (the kit may not take three.js); rewritten to follow the kit's rule at 22:52, reviewed twice, green.
- 22:58 | game side done and played headless on Toy and Broadcast, upright and sideways, no page errors.
- Measured headless (software GL, one run play each, script time only, not the GPU and not a phone): median frame 1.8 ms with effects on, 1.8 and 1.9 ms with them off.
- 23:07 | 3D_engine #351 merged (a191b6d), every run green. 23:13 | PR #480 opened here; review 1 PASS WITH NITS (539c7c3), review 2 PASS WITH NITS (4ecec7c), findings fixed.
- 23:17 | `fx-for_all_features` pushed for IN's test page: this lane on `in-all_features`, with rain and snow from WX's sky.
- With the switch off on the newer engine: quick, defense, Oklahoma Run and lessons played headless at both phone shapes, 3 plays each, no errors.

## Not done
- Dirt and grass stains on uniforms.
- Snow and rain kick-up is built and tested, but waits for WX's weather (#448) to say what the sky is.
- Nobody has seen it on a phone.

## Questions for J
- Effects switch off by themselves when frames of a play average over 24 ms, so a phone held at 30 frames a second loses them about a second into a play. Recommendation and default taken: keep it so, since smoothness comes first.
