# Sound and music

Everything is made in `src/audio` from arithmetic when the game starts. There are no recordings and no samples from anywhere else, and every tune was written for this game.

| File | What it holds |
|---|---|
| `dsp.ts` | Noise, filters, strings and struck objects |
| `effects.ts` | A recipe for each effect, and how loud it is |
| `instruments.ts` | The band: fiddle, viol, cittern, bass, whistle, drone, drums, anvil, spoons |
| `tunes.ts` | The tunes, as text |
| `band.ts` | Who plays what in each bar |
| `maker.ts`, `worker.ts` | Making it all in the background, so that no frame waits |
| `sound.ts` | The mixer, and the only file the rest of the game uses |

## Decisions where the page is silent

The page says "Drums and fiddles build as more guns join in."

- **What counts as joining in.** A gun counts for 10 seconds after each shot. The band answers to how many are counted, and each one adds less than the last, so big wars still have somewhere to go. It rises in seconds and falls slowly.
- **Order of entry.** Frame drum and a lone cittern; fiddle or whistle; bass, toms and shaker; second fiddle and snare; war drum; and last a line an octave up.
- **Each company has a tune.** The Ironwrights walk, with an anvil. The Tallow Company's reel has a sour second step. The Kitehands have a jig on a whistle, with spoons. You hear your own first, then a neutral one, then your rival's.
- **The dry wind** has its own tune, which starts when the wind does and returns every other time.
- **The title** has a slow air, and the battle behind it is turned down.
- **Distance.** Things away from the middle of the view are quieter and duller, and come from their side of the screen.
- **Signals** (bells, the horn, clicks) are not placed on screen and are never dropped when it is busy.

## Using it

```ts
sound.volume = sound.music = sound.effects = sound.ambience = 0.5; // each 0 to 1
sound.mute = true;
sound.levels(); // after changing any of those
sound.mood('camp'); // music for a briefing or map page
sound.open(world, project, me, { final: true }); // the last mission: every company's tune, never quiet
sound.cue('kite_up', spot); // any effect by name
```

## Checking it

`npx vite-node tools/listen.ts` writes every effect and tune to `playtest-out/sound`. `node tools/hear.mjs` plays the built game in a browser, records what reaches the speakers, and checks that it is unbroken, not clipped, and balanced.
