# Defenses evolve the way offenses do

- **J, 2026-12-30, about 15:05 PT:** "Yes I want the defensive adaptations and approve your recommendations". The list he approved: "Make defense evolve the way offense does: Start with a real book of defenses. Let ideas mix two defenses, and change blitzes, coverages and run fits. Test each idea in the situation it was drawn for. Keep the promising ones, let real games decide, and let teams copy what works." And: "I understand if this is a big change, but I want it."
- **Everything ships off** (`DEFAULT_DEFENSE_EVO.enabled`) until one last PR that waits for his word, with the league before and after in plain words.

## Why the first try found nothing ([defenses_learn](defenses_learn.md))

A staff started from a blank sheet each year, moved one or two men near where throws hurt it, practiced against every play in the league at once, and kept an idea only if it was two standard errors clear at 96 snaps: about 0.4 points a snap. A true gain of 0.1 almost never clears that, so nothing was kept and nothing could build on anything. Offenses hold a book of about 20 plays, cross and edit the better half, keep what shows promise over 32 practice snaps, and let real games sort it out.

## The shape

- **A defense is a whole defense**: the design we had (`DefenseDesign`, `src/league/adapt/defense_design.ts`: eleven seats, a spot and a job each) plus one optional field, `call: { coverage, blitzers }`. With it a design carries its own coverage; without it, it is laid on whatever was called, as before. Every old design reads and plays the same.
- **The starting book** is data: `BASE_DEFENSES` (`src/league/adapt/defense_base.ts`), the defense's side of the standard playbook.
- **Every rate is in one place**: `DefenseEvoConfig` (`src/league/adapt/defense_evo_config.ts`): ideas an offseason, practice, the bar, copying, the trim, how fast film moves the calls. It starts at the offense's numbers.
