# Your play spreads

J, 2026-12-29, on this idea among others: "I like 3,4,5 and 1 but don't want them locked yet". So it is built, switched off, and held for him. `DEFAULT_SPREAD_CONFIG.enabled` (`src/league/spread_config.ts`) is the switch.

Teams already copy a play you drew once they have seen it work, and draw up their own versions of it. The league keeps all of that; the player had to find a family tree at the bottom of a page to see any. This tells it for each play you drew:

- **Who took it, and who was first.** First means first to run it in a game. A team counts whether or not it still has the play.
- **What they changed.** Each play grown from yours, beside the play it grew from, in words read off the two drawings. Never why.
- **How it does.** Points added a play for the teams you gave it to and for everyone else, by season.
- **Who found the answer.** The defense, and the call, that held it furthest below what it makes against the rest. It is called an answer only when the gap is 3 standard errors or more; until then it is "best so far". The best of thirty defenses always looks good, so a plain ranking would name a lucky one.

It is told at the top of the play's page ("Where it went"), and the What changed card after a sim leads with it when another team first ran your play in those seasons.

## Rules

- It reports. No staff and no game reads any of it.
- Counted, never invented. Where the record can't say, the story says so. A play you gave a team and one it copied look the same once it has dropped it, so with the switch on the save keeps who you gave each play to (`DesignBook.given`). A team from before that is listed as "ran it, no longer has it", not as a taker.
- Two-point tries are left out: their points are on another scale.
- Points come from the seasons whose plays are still on the device. The screen says which.
- Each version of an edited play has its own story, as it has its own film.
