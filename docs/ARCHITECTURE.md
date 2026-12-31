# Where things live

```
src/sim/      the match itself. No drawing, no page, no clock, no Math.random.
  rules.ts      every number
  state.ts      the shape of a match, commands and events
  world.ts      orders, supply, one tick, winning
  fire.ts guns.ts trundlers.ts kites.ts claims.ts   one system each
  map.ts        plans -> maps, and the scattered map
src/campaign/ missions: maps laid by hand, goals, scripts and what is said
src/ai/       computer players: read the World, return commands
src/render/   draws a World; never changes it
src/audio/    sound and music, made from arithmetic: see SOUND.md
src/ui/       page overlay: tray, clock, icons, styles
src/game/     one battle on screen: input, aiming help, tips, settings
src/net/      playing with other people: rooms, lines, keeping copies in step
src/menus/    every screen that covers the battle
src/main.ts   starts battles, and the frame loop
electron/     the desktop window
tools/        arena (computers fight), playtest, handplay and matchplay (real browser), listen and hear (sound)
```

## Rules that keep areas apart

1. **The simulation is alone.** `src/sim` imports nothing from outside itself.
2. **One way in, one way out.** Everything a player does is a `Command` through `World.issue`. Everything that happens is a `SimEvent` from `World.drain`.
3. **State is plain data.** `World.state` can be turned into JSON and back at any tick and the match goes on identically. Saves, replays and multiplayer rest on this. Anything rebuilt from state (`supply`) lives on `World`. A computer player's `memory` is plain data too, and must be saved beside the state.
4. **Same seed, same orders, same match.** Random choices in the simulation use `state.rng`. Use `Math.sqrt` but not `Math.sin` and friends inside a tick: they can differ between machines. Map making does use them, so in multiplayer the host sends the finished map.
5. **Players have teams.** Ownership checks go through `World.hostile` and `World.team`, never `owner === me`, so that shared bridges work.
6. **Numbers go in `rules.ts`** and a change of rule goes in `DESIGN.md`.

Twenty ticks a second. Cells are `z * size + x`. Directions 0 to 3 are +x, +z, -x, -z. The camera looks from +x +z, so +x is down-right on screen and -z is up-right.

## Adding to the menus

- **A way to play** is a `Mode` in its own file in `src/menus`, added to the list in `modes.ts`. It gets a button on the main menu. `skirmish.ts` is the smallest example.
- **A screen** is a function that fills an empty sheet. `m.open(screen)` puts it on top, `m.back()` takes it off, and coming back to a screen builds it again. `m.button`, `m.pick`, `m.slider` and `m.row` make its parts; `m.onLeave` tidies up.
- **A battle** starts with `m.start(plan)`. The plan is plain data and names its mode, so the right `ended` screen appears even if the battle was saved and loaded in between. Record a win in `finished`, which runs the moment the battle is decided; `ended` comes five seconds later, and the player may have closed the game.
- **A setting** goes in `FRESH` in `src/game/settings.ts` and in `src/menus/options.ts`. `whenSettingsChange` puts it into effect.
- **A key** is an action in `src/game/keys.ts`. Never write a letter in a text: `kbd('axe')` gives the key the person chose, and `{axe}` does the same inside the tips.
- **Saved battles** are in `src/game/saves.ts`. A saved battle is `Battle.save()`: the plan, `World.state` and each captain's memory. New fields in `State` make old saves refuse to load by themselves; if the meaning of a field changes, raise `VERSION`. Campaign progress is `progress` in the same file, with `missionWon` to record a win.

## Who is in a battle

`BattlePlan.seats` lists everyone, in the order of the World's players. A seat with a `level` is played by the computer; one without is a person. Seats with the same `team` share bridges and win together. `plan.me` is the seat at this screen, and `plan.map` is a finished map, for missions and for a host that sends its map. Ask `Battle.sides` what to call somebody: it knows who is you, an ally or a rival.

## Missions

A mission is a `Mission` in `src/campaign/act*.ts`: a map, seats, goals, beats and lines. `Story` runs its script after every tick, and `Guide` shows it. `story.ts` and everything it uses draws nothing, so missions are tested without a screen.

- **Rules** that differ go in `limits` (one player) or `twist` (everyone). They are part of `State`, so the simulation still knows nothing of missions.
- **Goals** stay met once met. When all are met the mission is won, as it is when every rival hall has burnt. `fails` are other ways to lose.
- **Beats** make things happen, through `Stage`. A beat keeps nothing in variables: what it must remember goes in `stage.memory`, which is saved with the battle.
- **A seat with no level** does nothing by itself. Puzzle missions use that.
- `npx vite-node tools/mission.ts <id> steady 5` prints the map and lets a computer play the mission five times. `node tools/campaignplay.mjs`, after a build, plays the lessons with a real mouse and takes a picture of every mission.
`BattlePlan.seats` lists everyone, in the order of the World's players. A seat with a `level` is played by the computer; one without is a person. Seats with the same `team` share bridges and win together. `plan.me` is the seat at this screen, and `plan.map` is a finished map, for missions and for a host that sends its map. Ask `Battle.sides` what to call somebody: it knows who is you, an ally or a rival. `plan.style` picks a kind of scattered map. `src/game/lineup.ts` has the usual seat plans, and `src/game/livery.ts` decides who wears which colour: models take a `Livery`, not a company.

Maps come from `buildMap(plan, rng)`. `mirror: 'turn'` makes two sides, `'cross'` four corners, and `'none'` leaves every island where the plan puts it, with `home` giving the player's number.

## Playing with others

`src/net` is four layers, each knowing only the one below:

- `link.ts` is a line to everyone in a room; `trystero.ts` is the real one, and `tests/hub.ts` a make-believe one with delays and breaks.
- `messages.ts` lists everything that is ever sent, and `RULES`, a fingerprint of the rules. Two games with different rules refuse each other. If you change what an order means without touching `rules.ts` or `pieces.ts`, raise the number in it.
- `match.ts` keeps one battle the same everywhere. It is a `Feed` (`src/game/feed.ts`): `Battle` asks it how fast to run and which orders come next.
- `session.ts` is the lobby, and what happens between battles.

**How a battle stays the same.** Only orders are sent. One person's game is the host. It gathers everyone's orders, closes a turn every tenth of a second, and sends it to all; everybody plays exactly those turns. The host also thinks for the computer's seats, so captains may use any arithmetic they like, but nothing in `src/sim` may. Every 5 seconds the host adds a fingerprint of the match. Whoever finds theirs differs asks for the whole state and goes on from it.

**When somebody goes.** If the host goes, the next person in the list takes over and `term` goes up by one; whoever has the highest term is right. In a duel the battle waits 30 seconds for them and is then won. In larger battles the computer takes the seat until they come back, on the same line or by typing the code again. `tests/storm.test.ts` breaks lines at random and checks that everyone ends up in one battle.

`node tools/twoplay.mjs` (after `npm run build`) plays two real windows against each other. With `--public` they meet the way players do; the Online play workflow runs both.

## Playing it from outside

`node tools/matchplay.mjs`, after a build, plays whole matches through the page: a computer decides, but every order is given with real keys and clicks, and halfway it saves, starts the game again and goes on. It fails if an order cannot be given by hand. `node tools/matchplay.mjs mission powder-row` plays a mission; puzzles follow a plan written in the tool.
