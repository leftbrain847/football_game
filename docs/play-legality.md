# Play legality: the formation rules

J (2026-12-06): "in play creation - offensive line out wide / swinging gate / eligible receivers - all in play.
Creativity is welcome and rule sets will let it be worth using. This should literally have requirements by the current
[pro] rules - with options to append any - and then let you drop all where you want, doing what you want, if legal."

The game holds every play, yours and the AI staffs', to a **rule set**: the standard formation rules, each of which the
commissioner can turn off or renumber, plus house formation rules added on top. Shipped text calls them the "standard
rules" and never names a league.

- Rules as data: `src/league/adapt/legality/rules.ts` (`STANDARD_FORMATION_RULES`, `HOUSE_FORMATION_RULES`,
  `checkFormation`); each rule has an id, a title, what it says in plain words, its number (when it has one) and a check
  that returns why in plain words and the players involved.
- The league's settings: the engine config's `formationRules` (`engine/src/config/formationRules.ts`,
  `DEFAULT_FORMATION_RULES` holds the standard numbers). The engine itself plays any formation; only the designer and the
  staffs read it. It sits in `LeagueWorld.rules` like every other commissioner rule, so a change starts next season
  and the rules log reads it back ("Seven on the line: 7 → 6").
- Who reads it: the designer's live check (`violationsOf` in `src/league/adapt/design.ts`), giving a design to a team
  (`giveDesign`), the staffs' calls (`playPriors` in `staff.ts`: an illegal play gets no weight, i.e. it is benched),
  copying and inventing (`learn.ts`: an illegal play is never copied or invented), and `benchedDesigns` (your given
  plays that a rule change made illegal, with why).

## The standard rules

Coordinates: a man is **on the line** when he is level with the ball (the designer snaps to it); **in the backfield**
when he is behind it.

| Id | Rule | Standard | Source |
| --- | --- | --- | --- |
| `maxMen` | No more than eleven on offense at the snap. | 11 | Rule 5-1-1 (eleven players a side). Fewer is legal. |
| `sevenOnLine` | At least seven players on the line of scrimmage. | 7 | Rule 7-5-1 (illegal formation: "seven or more players on the line at the snap"); confirmed by the league's video rulebook entry *Illegal Formation*. |
| `offLine` | A player not on the line is at least a yard behind it, except the man under center taking the snap hand to hand. | 1 yd | Rule 7-5 (backs). **Not confirmed from the rulebook text in this session** (the official site wasn't reachable); widely stated and the long-standing rule. |
| `maxBacks` | No more than four in the backfield, the quarterback included. | 4 | Follows from eleven men and seven on the line; stated as a rule in Rule 7-5. Secondary source: Wikipedia, *Formation (American football)*. |
| `fiveIneligibles` | At least five players on the line wear 50–79 and haven't reported eligible. | 5 | Rule 7-5 / Rule 5-1 numbering. **Uncertain detail:** whether a reported man numbered 50–79 still counts toward the five. The game says he doesn't (he has reported a change of eligibility). |
| `numbers` | A man wearing 50–79 or 90–99 may catch a pass only after reporting eligible to the referee. | on | Numbering since 2021: ineligible 50–79 and 90–99 (Football Zebras, *Everything you need to know about eligibility reporting*, updated for the 2021 numbering); the league's glossary *Ineligible Receiver*; reporting procedure in PFT, *NFL reminds teams of procedures for reporting as eligible*. |
| `covered` | Only the two ends of the line and the backs may catch a pass; a man covered up on the line may not. | on | Rule 8-1 (eligible receivers). |
| `offside` | Nobody on offense lines up past the ball at the snap. | on | Rule 7-4 (neutral zone). |
| `snapper` | Someone on the line is over the ball to snap it. | on | Rule 7-3 (the snap). |
| `motion` | At most one man in motion at the snap: a back, moving parallel to the line or away from it. | 1 | The league's video rulebook, *Illegal Motion*: only a backfield player may be in motion at the snap, parallel to or away from the line. The designer has no motion yet, so today this rule never fires on a design; it is checked as soon as one carries motion. |
| `maxReported` | How many may report eligible on one play. | all (11) | **Not found in the standard rules**: no per-play cap turned up, so the standard is no cap. The limit in practice is `fiveIneligibles`. The commissioner can set one. |

Not modelled: the one-second set before the snap after a shift (the designer has no shifts), the snapper's own
movement, illegal substitution, and uniform numbering by position (the rules read only whether a number is in an
ineligible range).

## House formation rules (append)

| Id | Rule |
| --- | --- |
| `anyEligible` | Anyone can catch: numbers and covered-up spots don't matter. |
| `tightLine` | No split linemen: a lineman (50–79) on the line stays within 3 yards of the next man. |
| `qbUnderCenter` | The quarterback takes the snap: no direct snaps to a back. |

Add one by adding an entry to `HOUSE_FORMATION_RULES` (and an `off` default in `DEFAULT_FORMATION_RULES.house`); it
shows in the commissioner's Formation house rules group by itself.

**"12 men on offense"** isn't offered: the engine plays eleven a side (`formation.offenseCountRange`), and the defense
has eleven. It would need the engine's formation, personnel and lineups to take twelve.

## Engine limits (not rules of football)

The designer also lists what the engine can't play, marked as such and never turned off by a rule set: five players
besides the QB and the line, each a WR, TE or RB; nobody more than 15 yards deep; the QB at least a yard behind the
ball and in bounds; nobody standing on anybody; the snap reaches the QB unless it's a direct-snap run; routes and run
paths the engine knows.

## The staffs' own formations

The AI's programs line up through the engine's parametric spots, which draw the split end and the flanker both on the
line. Read literally, that covers the tight end. The legality view (`viewOfProgram`) reads the outside receiver a yard
off the line when that is what makes an inside man who runs a route an end, as a coach lines it up, provided the line
keeps its seven. Under the standard rules every play in the base book and every one-step mutation is legal (tested);
long mutation chains can reach four backs and a flanker (five in the backfield), which the standard rules now bench.

## Sources

- The league's video rulebook: *Illegal Formation*, *Illegal Motion* (operations site; not reachable from this session,
  so quoted from search summaries).
- The league's glossary: *Ineligible Receiver*.
- Football Zebras, *Everything you need to know about eligibility reporting* (2015, updated for the 2021 numbering).
- Pro Football Talk, *NFL reminds teams of procedures for reporting as eligible*.
- Wikipedia, *Formation (American football)*; *Motion (gridiron football)*.
