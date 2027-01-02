# Minds: driving any of the 22 men (the learning rebuild's controller)

J, 2027-01-02 (docs/decisions/learned_matchups.md): "switch learning & assignments from off to full ... for any player". Engine: `engine/src/sim/minds.ts`. Off unless someone sends a `mind` input; with none, every play is as before.

## How to use it

```ts
import { step, openActs, type StepInput } from 'engine/src';

// Take him before the snap. From now on the engine decides nothing for him: he stands until told otherwise.
s = step(s, [{ type: 'mind', id: 'd3' }, { type: 'mind', id: 'o2' }], config);
s = step(s, [{ type: 'snap' }], config);

// Each look (say every 2 ticks), as many men as you like in one call. What you leave out stands.
s = step(s, [
  { type: 'mind', id: 'o2', go: { x: 0, y: 1 }, block: true },       // blocker: fire out, block whoever he meets
  { type: 'mind', id: 'd3', go: { x: 0.5, y: -1 } },                 // defender: run there
  { type: 'mind', id: 'd3', act: { do: 'shed', move: 'rip' } },      // once, now
], config);

openActs(s, 'd3', config); // ['shed'] – what would do something this tick: a mind's mask
```

- **`go`**: direction (x across, y downfield), length = share of top speed. `{x:0,y:0}` stops him. It holds until changed.
- **`block`**: offense without the ball. `true` whoever he meets, an id for that man only, `false` lets go.
- **`act`**: one thing, once. Not possible now = nothing happens.
- **`mindOff`** gives a man back to today's AI at any moment.
- A person's thumb can send the same inputs. The same inputs on the same ticks replay the play exactly. `step` takes `StepInput` (a `PlayerInput` or a mind's order); they are not in `PlayerInput`, so today's play log and its format don't move: keep your own list of what was sent.

| Drill | Offense man | Defense man |
|---|---|---|
| Run blocker v defender | `go`, `block` | `go`, `shed`, `tackle` |
| Pass blocker v rusher | `go`, `block`, `sit` (against a bull rush; only with `next.du`) | `go`, `shed` with a move, `tackle` (the passer) |
| Receiver v coverage | `go` | `go` |
| Passer v pressure | `go` in the pocket, `throw`, `throwAway`, `tuck` | `go`, `shed`, `tackle` |
| At the ball | `go`, `catch` | `go`, `pick`, `swat` |
| Carrier v tackler | `go`, `move` | `go`, `dive` (the plain dive a person's button makes, what Learned Oklahoma teaches; `tackle` with `next.du` is the harder launch at him) |

## Blocks with a driven man in them (`minds_block.ts`, numbers in `config/minds.ts`)

- Each man pushes the way he goes. Straight into each other, two men both working give exactly today's push for their ratings and size; a man who stands is walked back.
- Going sideways, a man slides round the other. A blocker who slides with him stays in front. Today's AI blocker slides back at once.
- **A driven defender who stands never comes off a block.** One who works has today's chance; once the blocker is behind the way he is going he gets free quickly. `shed` is today's rush move, with its own wait for each man.
- A driven blocker's `block: false` lets go. He may also block a man who isn't rushing on a run, never downfield on a pass.
- Inside 5 yards a driven receiver has no right of way, so a cover man can stand in his way. Past it he has, as today.

Measured (80 plays a row, four linemen v the AI's line, today's league rules off / on): time in each block on a mesh pass, AI rushers 3.2 s / 2.9 s; driven straight at the ball 3.3 s / 2.7 s; driven and using `shed` whenever open 0.8 s / 2.5 s; standing, never off. So a driven man who just goes at the ball is worth about what the AI's man is, before he has learned anything.

## A receiver's route running

It counts for a driven receiver as it does on a drawn route: how sharply he turns, how much speed he keeps in the cut and how fast he comes out of it (`next.mn.breaks`), while he is turning onto a new way. Measured on a dig, from the break to 8 yards across, ratings 20 / 50 / 90: drawn 1.15 / 1.05 / 0.85 s, driven 1.05 / 0.95 / 0.90 s.

## What it costs

All 22 men looking at once, each with his own mind, takes 0.5 to 0.95 ms on one core here, ten times a second; the engine's tick takes 0.2 to 0.4 ms, twenty times a second. That is about 2% of the time there is. Worst single look 5.5 ms. A phone was not measured.

## What stays the engine's

- The body: speed, turning, contact, and every roll (shed, tackle, catch, sack). A defender who runs into the carrier still tries the tackle; a ball that comes down in a man's reach is still fought for.
- The exchange: on a run call the ball changes hands when the back is at the mesh at the right time. If the back isn't there, the passer keeps it. So leave the back and the passer without orders until he has the ball: standing where they line up, he got it 20 of 20 on inside zone, toss, outside zone and power; sent right at the snap he missed it every time on inside zone and power.
- How a receiver goes for a ball when his mind says nothing (`catch` overrides it), and a tackler's style.
- The play clock on the passer (`sim.pocketTimerMs`).
