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
| Pass blocker v rusher | `go`, `block` | `go`, `shed` with a move, `tackle` (the passer) |
| Receiver v coverage | `go` | `go` |
| Passer v pressure | `go` in the pocket, `throw`, `throwAway`, `tuck` | `go`, `shed`, `tackle` |
| At the ball | `go`, `catch` | `go`, `pick`, `swat` |
| Carrier v tackler | `go`, `move` | `go`, `tackle` |

## What stays the engine's

- The body: speed, turning, contact, and every roll (shed, tackle, catch, sack). A defender who runs into the carrier still tries the tackle; a ball that comes down in a man's reach is still fought for.
- The exchange: on a run call the ball changes hands when the back is at the mesh at the right time. If the back isn't there, the passer keeps it.
- The play clock on the passer (`sim.pocketTimerMs`).
