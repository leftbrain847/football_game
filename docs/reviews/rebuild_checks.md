# Which checks should the rebuild keep?

For J to decide. Written 2027-01-02 by lane RK. **No check was changed.** Everything below is a recommendation until you say yes, and then each change is its own pull request.

## The short answer

- **Drop "prove new beats old".** You are right about it. It asks a question our tests are too small to answer.
- **Drop the tests that say how a man must play** ("a small back facing a backer rarely trucks"). They contradict "a goal, never how". Measure it and show it to you instead.
- **Keep everything that catches broken code, a game that can't be replayed, or a privacy or legal problem.** Learning changes none of that.
- **Add seven small checks** made for minds that learn. Without them, dropping the others would leave a hole.
- **Nothing is dropped until the old system is removed.** Until then today's game still needs its checks.

## Why "prove new beats old" should go

- **It can't see what it is looking for.** Three learning parts were each tried over 24 seasons. Each margin of error was 0.2 to 0.6 points a game, and a part had to win by twice that. Borrowing from similar plays was nearer the truth when checked directly, and still failed ([what_defenses_see](../decisions/what_defenses_see.md)).
- **The rebuild isn't the same game.** When both sides learn, each gain is answered by the other, so the score can stay flat while both get better.
- **What it did protect:** a change that quietly makes the football worse. Three things take over: each stage must beat an empty man, the realism page, and your own eye on a test build.

**What you give up:** a slow slide that nobody notices by eye and that stays inside your realism ranges could get through.

## Every kind of check we have

Sizes are from the repo today: 768 test files, about 6,400 tests, about 2.5 hours of computer time split over 12 machines. Nearly 60% of that time is the league tests. Counts are by folder or by searching the files, so read them as close, not exact.

### Is the code sound?

| Check | What it protects | For the rebuild | Why |
|---|---|---|---|
| Type check and builds | The app compiles and opens | **Keep** | Nothing to do with learning |
| Engine rules (134 files) with the play physics, clock and downs | Football's rules hold | **Keep**, except tests of how a man chooses | Minds play inside these rules |
| Extreme bodies and ratings | No crash, no endless play, no nonsense numbers | **Keep, and add minds** | An empty or half-trained man does odd things; the play must still end |
| The game and its screens (about 360 files) | Buttons, cameras, menus and touch work | **Keep** | You still play on them |
| Tests that read the code's wording instead of running it (about 38 files) | That a line is still there | **Change** when one gets in the way | They fail when code is reworded and nothing broke. Two did in one run this morning. Test what it does |
| Time limits and speed | No hangs; seasons sim fast | **Change** | 3 of 14 failed runs were tests running out of time. Give slow tests room, and add a phone speed test with 22 minds |
| Area notes and links | The next session knows what changed | **Keep** | Cheap, and many sessions are working at once |

### Is it the same game every time?

| Check | What it protects | For the rebuild | Why |
|---|---|---|---|
| Same seed, same result; replays match the play | Film, replays, "make again", finding bugs | **Keep. The most important one** | Training can't be trusted or repeated without it. It caught real breaks on Dec 31 |
| Pinned results, engine only (2 fingerprints) | Speed work changes nothing by accident | **Keep** | The physics isn't being rebuilt |
| Pinned results, whole games and leagues (2 fingerprints and 12 games) | The same, for leagues | **Drop** when learned minds run the league | Every retraining moves them all, so they would only say "you trained". The row above covers the real risk |
| "Switched off, it is exactly as before" | A new feature can't leak into today's game | **Keep now, drop with the old system** | It is what protects the live game tonight. Once the old system is gone there is no "before" |
| Old saves still open | Your leagues survive an update | **Drop once, at the switch. Then keep** | You said old leagues needn't carry over. An old save must still say so plainly, not crash |

### Is the football any good?

| Check | What it protects | For the rebuild | Why |
|---|---|---|---|
| New must beat old before it goes on | Against making things worse | **Drop** | Above |
| Tests that say how men play ("a small back rarely trucks") | Believable choices | **Drop as pass or fail. Show them** | They write the answer in advance |
| Tests that the old system learns (new plays found, drafts follow the rules) | Your "change a rule, see what happens" idea | **Change** | Keep the question, ask it of the new minds. The old versions are among the slowest tests: three take about 23 minutes of computer time |
| Every play has a counter | No unbeatable play | **Change** | Ask it of trained men, not today's AI |
| Realism ranges (11 numbers, such as points and yards a carry) | It looks like football | **Change** | One page you can read, with ranges you set. Outside a range is a flag to you, not a block |
| Harder levels are harder | The difficulty setting means something | **Change** | If levels become learning stages, 20,000 reps must be harder to play than 1,000 |
| Long league runs and tuning reports, started by hand | The long view: does a league settle, does scoring climb | **Keep as reports** | They already inform and never block |
| A coach's idea must win in practice before it joins his book | Coaches don't keep lucky plays | **Keep** | This is part of the game: a coach deciding, not us testing. On New it cut no-better ideas kept from about 1 in 3 to 1 in 25 |

### Is it safe to publish?

| Check | What it protects | For the rebuild | Why |
|---|---|---|---|
| No calls to other sites; the published-page check; the login check after a deploy; GitHub's secret and dependency scanning | Your accounts and your players | **Keep** | Never traded for speed |
| Licences; no real team or league names | Legal trouble | **Keep** | Same |
| A second reader on risky changes | Mistakes tests don't ask about | **Keep** | The run logs show it stopping real bugs again and again, such as older seasons replaying differently |
| You look before it goes live | Your taste | **Keep** | This matters more once "beat the old one" is gone |

## The seven to add

1. **Empty means empty.** With no reps, every option is worth exactly 0 and he stands there. *(Built for Oklahoma; every matchup needs it.)*
2. **He learned something.** Each stage is played against a man who does nothing, and against his equal, on three seeds.
3. **It holds on men he never trained on.** New ratings and bodies, including unusual ones.
4. **He can't peek.** Change only what he couldn't know (the play called, what happens next) and his choice must not change. *The easiest mistake to make, and it would look like brilliant play.*
5. **The level below predicts the level above.** A man who wins more in the drill should win more in the full play. If he doesn't, the drill is teaching the wrong thing.
6. **No trick wins everything.** If one option is most of what a man does, or one play beats every defense, it is flagged. The back who juked on 87% of reps would have been.
7. **Saved training loads and matches.** A stage file gives the same choices on your phone as where it was trained.

Checks 1, 4 and 7 should block a change. 2, 3, 5 and 6 should report to you, because "how much is enough" is your call.

## What the last failures were

GitHub still lists 327 runs of the main check, nearly all from Dec 31 to today. 14 failed. I read GitHub's failure notes on all 14:

| Why it failed | Runs |
|---|---|
| A switch or new feature moved results or screens that tests held still | 5 |
| A test ran out of time | 3 |
| An outside library update broke the build or the field drawing | 2 |
| A saved season grew past its size limit, with nothing else failing | 2 |
| The code was reworded and a test was reading the words | 1 |
| A color name that didn't exist | 1 |

So 6 of 14 (time, size, wording) didn't point at anything wrong in the game. This doesn't show what was caught before a push.

## What I need from you

1. **Drop "prove new beats old"?** I recommend yes, with the seven new checks going in first.
2. **Turn "how men play" tests into a page you read?** I recommend yes.
3. **Realism page: your ranges.** I would start from today's 11, and you change any that look wrong.
4. **Drop old saves once, at the switch?** You have already said they needn't carry over; this confirms it.

If you agree with all four, reply: **"Yes to the checks plan."**

**Order after that:** add the seven, build the realism page, move each old test as its piece is rebuilt, and remove the rest in the same pull request that removes the old system.

## Not checked

- I sorted tests by folder, name and search, and read a sample. I did not read all 6,400.
- I didn't measure how much faster the checks would get. Most of the league tests' time goes on the old learning, so it should be a lot; that is a guess.
