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
| What joins? | Tiles side by side join by themselves. Islands belong to nobody and carry supply for everyone. Nobody can use a rival's home island. | Simple to see. |
| "Fits one gun" | Counts Swivels, Long Toms and Firepots. Palisades, Pumps and Magazines go on any free tile, one to a tile. On land the only limit is room. | A gun and its pump should fit on one span. |
| Discarding | Costs 1 timber, and never deals the same piece back. | The page suggests it. |
| Being broke | The hall gives 1 timber every 4 seconds. | Nobody can be stuck with nothing to do. |
| Burning | A plank burns for 10 seconds, hurting what stands on it, and then falls. | Time to react and to lose a gun. |
| Fighting fire | A doused plank will not catch again for 6 seconds. The Axe cuts any plank of yours at once. The Torch lights one. | Makes a long burn feel like your own mistake. |
| Pitch on iron (Tallow) | Burns for 8 seconds and hurts what is there, but does not spread from iron or destroy it. | Keeps "iron never burns" true. |
| What do guns aim at? | Swivel: guns, then works, the hall, trundlers, walls, planks. Long Tom: the first thing standing on its line, or else planks. Firepot: the best target in reach, magazines first. | Predictable. |
| Wreckage | Half the cost, rounded up, left on the tile. If the tile falls, it is lost. Trundlers cross rival planks to get it. | Burning denies salvage; shooting does not. |
| Trundlers | Two to a wreck, up to 9, replaced free every 5 seconds. One with no way home for 10 seconds gives up and is replaced. | Losing them costs time, not the match. |
| Ending | From 17 minutes each hall loses 1 strength every 3 seconds. If all fall together, whoever hauled more timber wins, or else a coin toss. | Every match ends. |
| Maps | Homes in opposite corners, or in all four. Islands are scattered in one half or quarter and mirrored. Four kinds, picked at random or by hand: Scattered isles, The great wreck, Shoals, Deep sky. | Same map kind, new islands each time. |
| A wreck of 100 timber or more | Has a bigger hulk, and each side works it with four trundlers. | Two could never strip it in time. |
| Partners | Share bridges, supply, building ground and drawbridges, and can give each other timber. Each keeps their own purse, hand and trundlers. Only the owner can cut, burn or pull down their things. Partners start in neighbouring corners. | Shared enough to matter, without letting one spoil the other's work. |
| When a partner's hall falls | The survivor takes over their bridges, guns and timber. | The side is weaker, but not broken at a stroke. |
| When a side's last hall falls and the war goes on | The town cuts its bridges loose, its guns on land become wreckage, and its home island is open to everyone. | Clears the sky, and gives the others something to race for. |
| Knocked out of a four-way war | The battle ends for you there. | Watching computers finish is dull. |
| Colours | Each company flies its own. A second player of the same company gets a spare. In 2 against 2 one side wears blue and teal, the other red and yellow. | Friend and foe must be told apart at a glance. |
| Damp roofs | Halls take half damage for the first 4 minutes. | A rush can hurt, but rarely ends a match before it starts. |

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
| Light and quick | Their spans go down in nine tenths of the time. | Three quarters won too often: 21 of 26 computer matches, against 21 of 30. A slower post (6 seconds to build) and 10 damage a bomb then made it 15 of 24. |

## The campaign

The page gives the hero (Pim Underhay, hired by whoever is losing), four twists and the ending. The rest is decided here.

| Question | Decision | Why |
|---|---|---|
| Shape | Four acts. Pim works for the Ironwrights, then the Tallow Company, then the Kitehands, and is alone at the end. Each act ends with the hirer winning, so Pim moves on. | "Hired by whoever is losing" becomes the plot, and each company is played for long enough to know it. |
| Tutorial | Missions 1 to 3, one idea each: build and shoot; fire; going round, and supply. Lessons stay up until done, and an arrow shows where. | A stranger learns by doing, in real battles with something to win. |
| Order | Each mission opens the next. After a loss a mission can be skipped. | Nobody is stuck for good. |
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
| Hand-made maps | Missions always have the same map and first pieces. | A puzzle must be the same puzzle when tried again. |

## Numbers that moved

| What | Page | Now | Why |
|---|---|---|---|
| Flat shots against planks | not given | 40% damage | At full damage Long Toms erased bridges, and whoever fired first won. |
| Hall damage a shot | not given | Swivel 0.2, Long Tom 1.2, Firepot 1, magazine blast 8 | At 1, 4 and 3, a rush won in 90 seconds. |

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

It uses the same commands and the same timber as a person. Harder levels think more often and more clearly, and the easier ones hold back at the start unless attacked. It never gets extra timber.

## Saving

A battle is kept automatically every minute, whenever it is paused, and when the game is closed, so nobody loses one by leaving. The last three battles are kept this way and up to twenty more on purpose. A finished battle drops its automatic save, so a loss cannot be undone by accident, but a deliberate save stays. Battles with other people are never saved.

## Look

Solid models with a fixed high camera, drawn at half size, cut to a limited palette with a dither, and scaled up with hard pixels. This is live 3D rather than stored sprites: it gives the look of the concept pictures, which are themselves small 3D renders, and any new model matches at once.

The concept pictures are matched in these ways: ragged shores with a broad tan lip (grass still stops where building stops) and rock that hangs in broken steps; grey-lavender cloud combed into wisps over navy; olive grass and brown, not orange, planks; long hard shadows; flames in three layers of crisp cones; and smoke as lumpy columns, dark at the foot and pale at the top. Burning planks blacken, and explosions light what is around them. A roof is the team colour a little weathered, so that posts and guns, which matter more, stay brighter.
