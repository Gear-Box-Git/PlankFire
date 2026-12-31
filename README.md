# Plankfire

A real-time strategy game of artillery war on bridges between floating islands. Push your planks across the sky, plant guns on them, and burn down your rival's Great Hall before they burn yours.

![Red and blue bridges meet over an island in the middle, with guns firing from both](docs/battle.jpg)

## Play it on Windows

Get either file from the [latest release](https://github.com/Gear-Box-Git/PlankFire/releases):

- `Plankfire-x.y.z.exe` runs by itself. Nothing is installed.
- `Plankfire-x.y.z-windows.zip` holds the same game in a folder. Unzip it and open `Plankfire.exe`. It starts a little faster.

The files are not signed, so Windows may say it does not recognise the app. Choose **More info**, then **Run anyway**.

## How to play

1. Pick one of your three spans and click in the sky beside your island. `R` turns it.
2. Reach a shipwreck. Trundlers bring its timber home, and timber is your only money.
3. Plant guns on your bridges and islands. They fire by themselves.
4. Hold islands. Keep a bridge to one for 6 seconds and it is yours: only you can build there and strip its wreck, and it pays a little timber. Leave a gun on it, or a rival can take it.
5. Keep your line joined to your hall. Guns that are cut off have 10 shots left.
6. Watch for fire. It takes the next plank every 3 seconds: cut ahead of it with the Axe, or keep a Pump close.
7. Take the rival hall from 100 to 0.

| Keys | |
|---|---|
| `1` to `3` | pick a span |
| `4` to `9` | Swivel, Long Tom, Firepot, Palisade, Pump, Magazine |
| `0` | Kite post (Kitehands only) |
| `R` | turn what you are placing |
| `X`, `T` | Axe, Torch |
| Right-click, `Esc` | put the tool away |
| Drag, `W A S D`, arrows | look around |
| Wheel | zoom |
| `Space`, `F`, `H` | pause, speed, go home |
| `F11` | full screen |

Every key but the arrows, `Space` and `Esc` can be changed under Settings.

New here? Choose **Campaign**. The first three missions teach the game by letting you play it.

## What is in it

- **A campaign of 18 missions**, each a battle with a twist, at three levels. A mission you have tried can be skipped.
- **Single battles** against the computer: 1 against 1, 2 against 2 with shared bridges, or a four-way war, on fresh mirrored maps of four kinds.
- **The same three battles with other people**, online.
- **Three companies.** The Ironwrights build in iron, the Tallow Company fights with fire, and the Kitehands bomb from the air.
- **Saving.** The battle you are in is kept when you leave or close the game, and you can save others from the pause menu.

## Known gaps

- No person has yet judged the balance or the difficulty. Programs have won all 18 missions, each through the real mouse and keys, most of them on Gentle. How that feels to a newcomer is still to be found out.
- An early lead is often decisive: between equal computers, whoever is ahead a third of the way in wins about three times in four, or more.
- Shooting starts in the first minute, sooner than the design wanted. A quarter to nearly half of even battles last until both halls burn down, from 17 minutes on.
- Online play has been tested between windows on one machine, not between two homes.
- Windows only, and not signed. There is no Mac or Linux download, though the game runs in a browser from its source.

## Playing with others

Choose **Play with others**, open a room, and send its six-letter code to your friends. They choose the same and type the code. You can fight 1 against 1, 2 against 2 or a four-way war, and the computer fills empty seats. Everyone needs the same version of the game.

It is free and needs no account. Games connect straight to each other, which means the people you play with could see your internet address, as in any direct call. Some office, school and phone networks do not allow it; if yours is one, try another network.

## Working on it

Needs Node 22.

```
npm install
npm run dev        # play in a browser
npm test           # rules, maps, whole matches
npm run arena      # computers fight each other, for tuning
npm run dist:win   # build the .exe and .zip into release/ (on Windows)
```

[docs/DESIGN.md](docs/DESIGN.md) records the rules and why they are so. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) says where things live.

Code, art, sound and music are original and under the [MIT licence](LICENSE). The Grenze and Alegreya Sans typefaces are under the SIL Open Font License.
