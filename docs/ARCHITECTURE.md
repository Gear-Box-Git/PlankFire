# Where things live

```
src/sim/      the match itself. No drawing, no page, no clock, no Math.random.
  rules.ts      every number
  state.ts      the shape of a match, commands and events
  world.ts      orders, supply, one tick, winning
  fire.ts guns.ts trundlers.ts   one system each
  map.ts        plans -> maps, and the scattered map
src/ai/       computer players: read the World, return commands
src/render/   draws a World; never changes it
src/audio/    sound and music, made from arithmetic: see SOUND.md
src/ui/       page overlay: tray, clock, icons, styles
src/game/     one battle on screen: input, aiming help, tips, settings
src/main.ts   menus and the frame loop
electron/     the desktop window
tools/        arena (computers fight), playtest and handplay (real browser), listen and hear (sound)
```

## Rules that keep areas apart

1. **The simulation is alone.** `src/sim` imports nothing from outside itself.
2. **One way in, one way out.** Everything a player does is a `Command` through `World.issue`. Everything that happens is a `SimEvent` from `World.drain`.
3. **State is plain data.** `World.state` can be turned into JSON and back at any tick and the match goes on identically. Saves, replays and multiplayer rest on this. Anything rebuilt from state (`supply`) lives on `World`. A computer player's `memory` is plain data too, and must be saved beside the state.
4. **Same seed, same orders, same match.** Random choices in the simulation use `state.rng`. Use `Math.sqrt` but not `Math.sin` and friends inside a tick: they can differ between machines. Map making does use them, so in multiplayer the host sends the finished map.
5. **Players have teams.** Ownership checks go through `World.hostile` and `World.team`, never `owner === me`, so that shared bridges work.
6. **Numbers go in `rules.ts`** and a change of rule goes in `DESIGN.md`.

Twenty ticks a second. Cells are `z * size + x`. Directions 0 to 3 are +x, +z, -x, -z. The camera looks from +x +z, so +x is down-right on screen and -z is up-right.
