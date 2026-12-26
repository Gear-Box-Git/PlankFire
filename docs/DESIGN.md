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
| Ending | From 17 minutes each hall loses 1 strength every 3 seconds. If both fall together, whoever hauled more timber wins, or else a coin toss. |
| Damp roofs | Halls take half damage for the first 4 minutes. | A rush can hurt, but rarely ends a match before it starts. | Every match ends. |

## Numbers that moved

| What | Page | Now | Why |
|---|---|---|---|
| Flat shots against planks | not given | 40% damage | At full damage Long Toms erased bridges, and whoever fired first won. |
| Hall damage a shot | not given | Swivel 0.2, Long Tom 1.2, Firepot 1, magazine blast 8 | At 1, 4 and 3, a rush won in 90 seconds. |

Fire spread (3 seconds, 1.5 in the dry wind), costs, ranges, the ten shots and the 12-minute dry wind are as on the page.

## The computer

It uses the same commands and the same timber as a person. Harder levels think more often and more clearly, and the easier ones hold back at the start unless attacked. It never gets extra timber.

## Saving

A battle is kept automatically every minute, whenever it is paused, and when the game is closed, so nobody loses one by leaving. The last three battles are kept this way and up to twenty more on purpose. A finished battle drops its automatic save, so a loss cannot be undone by accident, but a deliberate save stays. Battles with other people are never saved.

## Look

Solid models with a fixed high camera, drawn at half size, cut to a limited palette with a dither, and scaled up with hard pixels. This is live 3D rather than stored sprites: it gives the look of the concept pictures, which are themselves small 3D renders, and any new model matches at once.

The concept pictures are matched in these ways: ragged shores with a broad tan lip (grass still stops where building stops) and rock that hangs in broken steps; grey-lavender cloud combed into wisps over navy; olive grass and brown, not orange, planks; long hard shadows; flames in three layers of crisp cones; and smoke as lumpy columns, dark at the foot and pale at the top. Burning planks blacken, and explosions light what is around them. A roof is the team colour a little weathered, so that posts and guns, which matter more, stay brighter.
