# Design record

The design page sets the rules, the feel and the look. This file records what it left open, and every number that moved. The live numbers are in `src/sim/rules.ts`.

## Decisions where the page is silent

| Question | Decision | Why |
|---|---|---|
| What is a tile? | One bridge width. Maps are 35 x 35 tiles, with homes in opposite corners. | Makes ranges of 4 and 12 read well on screen. |
| Piece shapes | Straight and Iron 4 tiles; Elbow 3+2; Fork 5, entered from an arm or the stem; Deck a 2x2 square with a one-tile lead; Drawbridge 4, of which the middle two lift. | Follows the drawings on the page. |
| What do spans cost? | 1 timber each. | Timber is the only money, so ground has to cost some. |
| How fast are they laid? | 1 second a tile. The next piece is dealt when the span is finished. | Gives a race in the opening and limits spam. |
| Where can a span go? | It must start beside a bridge or island joined to your hall. It may not cover a rival's planks. Parts that come down on an island or your own planks rest there and are left out. | Without this, a gap of one tile could not be closed. |
| What joins? | Tiles side by side join by themselves. Islands carry supply for everyone, whoever holds them. Nobody can use a rival's home island. | Simple to see. |
| "Fits one gun" | Counts Swivels, Long Toms and Firepots. Palisades, Pumps and Magazines go on any free tile, one to a tile. An island away from home holds 4 guns a side; your own home has no limit. | A gun and its pump should fit on one span. Without the island limit the middle filled with a dozen guns, and the war left the bridges. |
| Discarding | Costs 1 timber, and never deals the same piece back. | The page suggests it. |
| Being broke | The hall gives 1 timber every 4 seconds. It gives faster, down to 40% of that time, as the hall burns, and in 60% of the time while no trundler has work. | Nobody can be stuck with nothing to do, and a side that is losing can still fight back. Working a wreck always pays better than sitting still. |
| Burning | A plank burns for 10 seconds, hurting what stands on it, and then falls. | Time to react and to lose a gun. |
| Fighting fire | A doused plank will not catch again for 6 seconds. The Axe cuts any plank of yours at once. The Torch lights one. | Makes a long burn feel like your own mistake. |
| Pitch on iron (Tallow) | Burns for 8 seconds and hurts what is there, but does not spread from iron or destroy it. | Keeps "iron never burns" true. |
| What do guns aim at? | Swivel: guns, then works, the hall, trundlers, walls, planks. Long Tom: the first thing standing on its line, or else planks. Firepot: the best target in reach, magazines first. | Predictable. |
| Wreckage | Half the cost, rounded up, left on the tile. If the tile falls, it is lost. Trundlers cross rival planks to get it. | Burning denies salvage; shooting does not. |
| Trundlers | Two to a wreck, up to 9, replaced free every 5 seconds. One with no way home for 10 seconds gives up and is replaced. | Losing them costs time, not the match. |
| Trundlers and gunfire | They do not set out along a way that a rival Swivel covers, and go home if there is no safe work. | They used to walk into the same gun every five seconds. Whoever got ahead starved the other, and an early lead won 88% of computer matches. It also makes Swivels a way to hold a wreck. |
| Ending | From 17 minutes each hall loses 2.5 strength every 3 seconds, so no battle passes 19. If all fall together, whoever hauled more timber wins, or else a coin toss. | Every match ends. |
| Maps | Homes in opposite corners, or in all four. Islands are scattered in one half or quarter and mirrored. Four kinds, picked at random or by hand: Scattered isles, The great wreck, Shoals, Deep sky. | Same map kind, new islands each time. |
| A wreck of 100 timber or more | Has a bigger hulk, and each side works it with four trundlers. | Two could never strip it in time. |
| Partners | Share bridges, supply, building ground and drawbridges, and can give each other timber. Each keeps their own purse, hand and trundlers. Only the owner can cut, burn or pull down their things. Partners start in neighbouring corners. | Shared enough to matter, without letting one spoil the other's work. |
| When a partner's hall falls | The survivor takes over their bridges, guns and timber. | The side is weaker, but not broken at a stroke. |
| When a side's last hall falls and the war goes on | The town cuts its bridges loose, its guns on land become wreckage, and its home island is open to everyone. | Clears the sky, and gives the others something to race for. |
| Knocked out of a four-way war | The battle ends for you there. | Watching computers finish is dull. |
| Colours | Each company flies its own. A second player of the same company gets a spare. In 2 against 2 one side wears blue and teal, the other red and yellow. | Friend and foe must be told apart at a glance. |
| Damp roofs | Halls take 35% harm for the first 7 minutes, and 2.5 times harm in the dry wind. | A rush can hurt, but rarely ends a match before it starts, and late attacks break a deadlock. |

## Island claims

Asked for after 1.0.0; the page has nothing on it.

| Question | Decision | Why |
|---|---|---|
| How is an island claimed? | By keeping a bridge to it for 6 seconds. There is no button. | Reaching it is the work, and everything else in this game acts on its own. |
| What if both sides arrive? | Nobody gets it until only one side has a gun there that can fire. | It gives the first guns in the middle something to fight over. |
| What does it give? | Only the holder's side can build there and work its wreck. It pays 1 timber every 20 seconds while joined to the holder's hall. | Ground worth fighting for, and a use for bare rocks. |
| How is it taken? | A rival bridge joined to it for 12 seconds while no gun of the holder's stands there that can fire. If the holder is still joined too, it only becomes free, and then goes to whoever has the only guns there. An attack broken off slips back at the same speed. | A gun is a garrison. Cut it off and let it run dry, or break it. Without the step of being free, an island with two bridges and no guns changed hands every 12 seconds. |
| Can rivals still cross it? | Yes, and it still carries their supply. | Otherwise a flag would be a wall, and a flag going up would cut off guns at a stroke. |
| How do you see it? | A flag, and the shore painted in the holder's colour. The taker's colour creeps round the shore as the flag comes down. Each hall's panel counts its islands. | Readable zoomed out. |
| When a hall falls | A partner inherits its islands. Otherwise they are free again. | As with bridges. |
| In the campaign | The same, but islands pay nothing. | Timber there is measured out for each puzzle. |

## The Kitehands

The page says only that their kites drop small bombs behind the front line, that one cut string ends the attack, and that they are light and quick.

| Question | Decision | Why |
|---|---|---|
| How do kites work? | A Kite post (4 timber, takes a gun's place) is theirs alone. It flies one kite by itself, up to 9 tiles, over walls and guns. The kite drops 3 bombs, comes back to be loaded, and goes again. | Guns act on their own in this game, so kites do too. The player's part is where the post stands. |
| What do they aim at? | Magazines, then pumps, trundlers, guns and the hall. Each Swivel that could reach the string puts them off. | Soft things behind the line. A defender who spreads Swivels out is rewarded. |
| How is a string cut? | Swivels shoot at any string within 4 tiles, and the third hit cuts it. The post then needs 20 seconds to sew another kite. Losing the post loses the kite, and a half-sewn one is finished at the next post built. | One Swivel lets a bomb or so through; two let almost none. |
| Can Swivels be kept busy? | Yes. A Swivel with a rival gun in reach fights the gun and leaves strings alone. | Kites and guns together beat either alone. |
| What do bombs do? | 10 damage and no fire. Any trundler within a tile is knocked down for 4 seconds and drops its load. | Fire belongs to the Tallow Company. When bombs killed trundlers, a kite in the first half minute starved the rival, and the Kitehands won 26 of 32 computer matches, many inside 5 minutes. |
| Cut off | A post has 10 bombs left, like any gun's 10 shots. | One rule for everything. |
| Light and quick | Their spans go down in nine tenths of the time, and their wooden planks have 70% of the usual strength. | Three quarters won too often: 21 of 26 computer matches, against 21 of 30. A slower post (6 seconds to build) and 10 damage a bomb then made it 15 of 24. |

## The campaign

The page gives the hero (Pim Underhay, hired by whoever is losing), four twists and the ending. The rest is decided here.

| Question | Decision | Why |
|---|---|---|
| Shape | Four acts. Pim works for the Ironwrights, then the Tallow Company, then the Kitehands, and is alone at the end. Each act ends with the hirer winning, so Pim moves on. | "Hired by whoever is losing" becomes the plot, and each company is played for long enough to know it. |
| Tutorial | Missions 1 to 3, one idea each: build and shoot; fire; going round, and supply. Lessons stay up until done, and an arrow shows where. | A stranger learns by doing, in real battles with something to win. |
| Order | Each mission opens the next. A mission that has been tried can be skipped. | Nobody is stuck for good. |
| Levels | Gentle, Steady or Fierce, chosen before each mission. Puzzles and lessons are the same at every level. | |
| Fair play | A rival in a mission may start with less timber, or be given it more slowly, never more or faster than usual. | The computer never cheats. |
| One long bridge | Each span starts from your newest one that still stands, or from any side of a neutral island it touches. | The page asks for a win with one long bridge; islands on the way keep it a battle. |
| Burning behind | Pim's camp moves from island to island, giving 6 timber at each, and the planks behind catch fire on arrival. | Supply runs from the hall, which is lost here. |
| Kites taught late | Mission 12 is a fort with nothing to cut, only a Magazine behind its guns. | The Kitehands' tool gets a problem that only it solves well. |
| Turncoat | Ottoline changes sides after four minutes, or once the Tallow hall is below 70, with a warning 25 seconds before. Only the Tallow hall has to burn. | A betrayal should be a surprise, never a trick. |
| Holding the middle | An island is held by the side with a gun on it and a bridge to it, while no rival gun is there. The clock never runs back. | Easy to say, and to see. |
| Storm | Lightning lights one plank every eight seconds, on each side in turn. | The weather has no favourites. |
| The finale | All three companies at once. It is won by hauling 150 timber home to mend the flagship, or by burning all three halls. | One against three is lost by waiting, so the goal rewards building outward under fire. |
| Pim's colours | Green in the last act, whoever's kit is in use. | Nobody's coat fits any more. |
| Length | Where a hall must burn, roofs dry after 2.5 minutes, the dry wind comes at 7 and embers at 12, and rivals have halls of 45 to 60. The rest keep the usual clock. | A mission should take five to twelve minutes; two careful sides otherwise stand off until the embers. |
| Poor Man's War | Won by breaking 25 of her guns, or by burning her hall. | Living off broken guns is the idea, so it is also the goal. |
| Hand-made maps | Missions always have the same map and first pieces. | A puzzle must be the same puzzle when tried again. |

## Numbers that moved

| What | Page | Now | Why |
|---|---|---|---|
| Flat shots against planks | not given | 60% damage | At full damage Long Toms erased bridges, and whoever fired first won. At 40% walls of guns locked up. |
| Hall damage a shot | not given | Swivel 0.2, Long Tom 2.4, Firepot 3, magazine blast 8 | At 1, 4 and 3, a rush won in 90 seconds, before roofs were damp. Now the damp roofs do that work, and guns can finish what they start. |
| Palisade strength | not given | 75 | At 90 a wall for 1 timber outlasted a Long Tom for 5. |
| Time between kite flights | not given | 8 seconds | With the thinner planks, brings the Kitehands level with the others. |

Fire spread (3 seconds, 1.5 in the dry wind), costs, ranges, the ten shots and the 12-minute dry wind are as on the page.

## Playing with others

| Question | Decision | Why |
|---|---|---|
| How do people connect? | Straight from one game to the other (WebRTC, through the Trystero library, MIT). To find each other, games with the same room code leave sealed notes on public Nostr relays. | Free, with no account and no server for anybody to run or pay for. |
| What does that cost us? | Some pairs of networks, mostly offices, schools and some phone networks, allow no direct line. The game says so and suggests another network. A paid relay would close that gap. | An honest limit beats a bill. |
| How do you meet? | A six-letter code. There is no list of strangers' rooms. | Needs no moderation. |
| Lag | Orders take effect a moment after the click, about the time a message takes to go there and back. The host's own orders are held back as long as a guest's take to arrive. | Hosting must be no advantage. |
| Pausing and speed | Neither exists online. The menu opens over the battle. | One person must not stop another. |
| Somebody leaves | A duel is won at once. If only the line broke, it waits 30 seconds. In larger battles the computer takes over until they come back. | Nobody else's evening is spoilt. |
| Cheating | Every order is checked by every game, but each game knows the whole match. | You play with friends. |

## The computer

It sees what a person sees, uses the same commands and has the same timber. It never gets extra.

- **It weighs everything in timber.** What would this gun destroy, or this pump save, for as long as it can expect to stand? A losing captain falls back and digs in instead of feeding guns to the enemy.
- **It knows what hangs by what.** It shoots at the plank whose loss would strand the most, and guards its own.
- **It picks a way round,** left, right or up the middle, and keeps to it for a minute or two. A person can see an attack coming and answer it, and matches differ.
- **It joins up guns that have been cut off,** and grows bolder about the hall as the dry wind nears.

| Level | Thinks every | Judgement | Holds back |
|---|---|---|---|
| Gentle | 5 s | Muddled. Does not see danger, and lets fires run. | 4 minutes, unless you attack |
| Steady | 2.6 s | Fair. Sees some of the danger, and spends as soon as it can. | 1 minute, unless you attack |
| Fierce | 0.9 s | Sharp. Waits for something worth the timber. | Never |

Patience with timber matters more than speed: teaching Fierce to wait for a good buy took it from 18 wins in 32 against Steady to 37 in 40.

### Balance, measured

`npm run arena` plays computers against each other and reports length, who won, and whether the match was in doubt. All figures are fierce against fierce.

- **Before this work** (Ironwrights against Tallow, 40 matches): median 8 minutes, and whoever led a third of the way in won 88%.
- **Ironwrights against themselves** (100 matches): median 15 minutes, middle half 10 to 18, and that figure is 74%.
- **Between companies** (60 matches each): Ironwrights 34 to 26 Tallow (median 12.5 minutes), Ironwrights 29 to 31 Kitehands (10.7), Tallow 29 to 31 Kitehands (9.7). Chance alone could explain each of these gaps. An early lead still wins 77% to 88%.
- **With island claims** (Ironwrights against Tallow, 64 matches): 30 to 34, median 11.6 minutes, 17% settled by the embers, and an early lead wins 78%. A match without them, over 48, came to 12.5 minutes, 42% and 75%. So claims break stalemates, and there is no sign beyond chance that they help whoever is ahead.
- **Still to improve:** a quarter to nearly a half of even matches pass 17 minutes and are settled by the embers, and first shots come within the first minute, not after three as the page imagines.

These are computers. No person has yet judged the balance.

## Saving

A battle is kept automatically every minute, whenever it is paused, and when the game is closed, so nobody loses one by leaving. The last three battles are kept this way and up to twenty more on purpose. A finished battle drops its automatic save, so a loss cannot be undone by accident, but a deliberate save stays. Battles with other people are never saved.

## Look

Solid models with a fixed high camera, drawn at half size, cut to a limited palette with a dither, and scaled up with hard pixels. This is live 3D rather than stored sprites: it gives the look of the concept pictures, which are themselves small 3D renders, and any new model matches at once.

The concept pictures are matched in these ways: ragged shores with a broad tan lip (grass still stops where building stops) and rock that hangs in broken steps; grey-lavender cloud combed into wisps over navy; olive grass and brown, not orange, planks; long hard shadows; flames in three layers of crisp cones; and smoke as lumpy columns, dark at the foot and pale at the top. Burning planks blacken, and explosions light what is around them. A roof is the team colour a little weathered, so that posts and guns, which matter more, stay brighter.
