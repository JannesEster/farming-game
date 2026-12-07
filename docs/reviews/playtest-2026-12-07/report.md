# Playtest, 7 December 2026

Live site: https://jannesester.github.io/farming-game/
Commit played: 7fe3418, "Hire farmhands, keep horses, and let the gear break".
Viewports: 1280x800 and 390x844. Fresh games, slot cleared each time.

The first ten minutes were real clicks, with no use of the debug hooks. The year runs used the live game's own day step, the same step the clock uses, so a season could finish. Hiring, repairs, lick, and the June sale were done with the on screen buttons.

## Verdict

Dust & Hooves is a real game. You can buy the ranch, last a year, hire people, fix a windmill, sell cattle, and lose the herd if you ignore the grass. A careful first year scored 100 out of 100 and ended at N$651,570 with 117 head. The first ten minutes are confusing, and once you know the June sale the danger mostly goes away. Fun 6. Clarity 4. Look 7. Phone 3. Stability 8.

## What works well

- The start screen is clear. Purse N$2,750,000, three save slots, and one sentence about drought, rain, and red tape.
- Up close, the cattle, trees, windmill, reservoir, and trough look like a farm. The herd has mixed colours and the yard reads at a glance.
- "Move the herd to Camp 1?" then Move here, the walk to the trough, and "Repaired for N$900. It took a day's work." all do what they say.
- The year card explains every point. A careful year can score 100. Leaving the herd in one camp kills it by April while cash is still over N$200,000.
- "Reload the start of this year" works. After selling the whole herd, it put the morning back to 1 August, 120 head, N$425,170.
- A version 7 save loads. Piet is on the farm, there is no horse, cash and the herd are intact, and the page did not throw.
- `npx tsc --noEmit` passed. `npx vitest run` passed 376 tests in 54 files. jsdom printed a canvas warning. It did not fail a test.

## Bugs

1. Major. The opening view hides the herd. Steps: New game, buy the Otjozondjupa cattle farm, name the farmer, press Got it. The cattle sit in the top right, cut off by the bar. Clicks in the middle of the map do nothing useful, and a toast says "Tap the herd first." A click on the visible sliver (about x=1180, y=150) does select them. Screenshot: `screenshots/02-herd-clipped.png`.

2. Major. The herd card contradicts itself. Steps: tap a cow. The card opens on Tag 113, "Cow. 407 kg", and a long list. The grass bar says 100%. The line under it says "About 3 days of grass left." The year line at the same moment says "none due to move." The tutorial promised camp, head count, and grass. Those sit under the list, and the tutorial card covers the To camp buttons. Screenshot: `screenshots/03-herd-card.png`.

3. Major. A breakdown card cannot repair anything. Steps: play to 2 September. The card says "Windmill stopped" and "Repair N$4500." The only button is OK. OK does not spend the money or clear the break. The repair button is lower down in Ranch ops, and the toast then says "Repaired for N$900" or "Repaired for N$4,500." The windmill in the picture still looks whole while the card says it has stopped. Screenshots: `screenshots/05-windmill-ok-only.png`, `screenshots/06-camp-map-repair.png`.

4. Major. On a phone the water card covers the menu. Steps: 390x844, new game, open the top right menu while the water card is up. Home is hidden under the card. Playwright could not click Sell / market because the water card took the click. The head count and "1 letter" sit on top of each other. The Ranch ops sheet scrolls, and the Maintenance row is cut off at the bottom of the screen. Screenshots: `screenshots/12-phone-open.png`, `screenshots/13-phone-menu.png`, `screenshots/14-phone-ops.png`.

5. Major. You can sell the entire herd on the first morning, and the failure screen then says Infinity. Steps: Sell / market, sell calves, tollies, oxen, heifers, all 88 cows, and all 3 bulls, then let one day pass. Cash becomes N$1,663,750 and head becomes 0. The card says "Condition is 77 and 0 head are left. Grass in Camp 6 was about Infinity days." After the sale, and before the day passed, the sheet still said "bulls 3" while the quote said "You have no bulls to sell." Screenshots: `screenshots/16-sold-the-herd.png`, `screenshots/10-infinity-days.png`.

6. Minor. Buying a horse says "One horse per rider (hand-1)" or "(hand-3)". The people are Piet, Dawid, Sara, Tomas, Anna, and Willem. The farmer in this test was also named Anna, so the crew and the farmer share a name. Screenshots: `screenshots/11-afrikaans.png`, `screenshots/17-max-crew.png`.

7. Minor. The buy card says 1 worker house. Ranch ops says 2 worker houses and 2 free slots, so you can hire two people without building. Screenshots: `screenshots/18-buy-card.png`, `screenshots/15-v7-piet.png`.

8. Minor. Zooming all the way out turns the farm into a speckled diamond on an orange field. Camp names become unreadable. A moderate zoom out is fine and shows fences and camp names. Screenshots: `screenshots/07-zoom-pixels.png`, `screenshots/06-camp-map-repair.png`.

## Confusing moments for a new player

- The first tip says "Tap the cattle once." The cattle are in the corner. At the same time a water card says "Send someone", and nobody has been hired.
- The year line on 1 August says "0 camps resting, none due to move." There are 9 camps. By 2 September, after one move, it correctly said "8 camps resting."
- Ranch jobs are Off, 1, 2, and 3. Nothing on the sheet says that those numbers are priority, or what a 2 does that a 1 does not.
- The current aim is on the blue line, which is good. The July advice (a farmhand takes jobs off your hands, a missed aim costs 25 points, a missed water round costs 8) starts as a "1 letter" chip. When it opens, it is one long banner across the map.
- The trouble card offers "Sell" and "Move" together. If you move, the market then says "Finish the herd move before loading stock." A June sale was refused for that reason and the year lost the sale aim.
- In August the lick control is already set to Summer phosphate P12. The season prompt then says this season wants the winter protein lick.

## Balance

Careful year, two hands (Piet and Dawid), two horses, repairs done from Ranch ops, lick set to whatever the prompt asked, camps rotated when grass got short, one sale on 1 June (36 tollies, 5 stoors, 4 oxen, 5 heifers, 11 cows):

- Score 100 out of 100, Thriving. All four aims met. Water rounds: 5 done, none missed in the dry.
- Condition stayed at 74 or better and finished at 89.8. Head went from 120 to 117. Cows went from 88 to 78.
- Rain this year 287 mm. That is the dry census season. There was a Late rains letter. There was no drought choice.
- Income N$549,300. Spend N$322,900. Net N$226,400.
- Cash on 1 June, before the cheque, was N$125,969. Cash on 1 July was N$651,570.
- The October money line, with that crew, was wages N$5,460, rations N$1,300, lick N$3,954, diesel N$4,569, repairs N$969, horses N$900, other N$5,690, total N$22,842.
- Both horses went lame. The letters were titled "Storm is lame" and "Rooibok is lame." There was no choice on the card. The bill just happened.
- The windmill, a trough, and later the solar pump broke. Fixes were N$900 and N$4,500.

That year is too safe if you already know to rotate and to wait for June. Condition never scared me. The scare is the cash, falling from about N$395,000 after the horses to N$125,969. Miss that cheque in year 1 and the next year starts thin. Make it, and the farm is comfortable.

A second year on the same save, same habits, rain 503 mm, condition 100, head 192, was solvent with no June cheque at all: income N$0, spend N$333,269, cash N$318,301. The score fell to 67 because the sale was blocked by a herd move (25 points) and the sale milestone was missed (8 points). After a good year 1, survival is easy. The score is the only thing that hurts.

Careless year. Nobody hired. Water skipped. Breakdown cards left on OK. The herd never left Camp 6. Nothing sold.

- 2 August: condition 64.5, cash N$425,170, 120 head. One skipped dry water round.
- 1 October: cash N$381,766, condition 65.3, 150 head, rain 4 mm.
- 3 November: cash N$355,815, condition 43.7, 178 head, grass about 0 days.
- 2 January: cash N$303,659, condition 28.9, 178 head, rain 121 mm.
- 3 April: cash N$222,537, condition 1.7, 178 head, rain 277 mm.
- Then "Herd lost." Condition 0, 178 head, Camp 6 about 0 days. Screenshot: `screenshots/09-herd-lost.png`.

Neglect is a real loss, and it is a grass loss. The herd got bigger because the calves were never sold, which made the one camp worse. Cash was never the thing that broke.

Hiring six people and buying four horses on day one left N$171,170 in the bank and a monthly total of N$37,302 (wages N$16,380, rations N$3,900, horses N$1,800). That is a real choice. Two hands is the comfortable crew. Six is a hole you dig before the first cheque.

The 100 feels fair for the careful year. The card still prints "Herd sale value -N$64,669" on that perfect year, then "Cost 0 points." It reads like a penalty for doing the sale the aim asked for. Selling the cull in April, and again in May, and again in June, did cost points: 18 points for breeding stock beyond the year's cull. One June sale did not.

## Phone

- The map is so far out that the cattle are a speck on the left, while "120 head" and "1 letter" overlap at the top right. Five taps on the map did not select the herd.
- The water card covers the top half of the screen, including part of the menu.
- Speed buttons are 28 pixels. The ranch button measured 38 by 30. The rain chip was 28 pixels tall.
- Ranch ops can scroll, and the last row (Maintenance) sits on the bottom edge.
- The page sets `maximum-scale=1` and `user-scalable=no`, so the browser itself will not pinch. The game has its own pinch, which is the right place for it, but the small buttons stay small.

## Art and readability

- The start screen, the year card, and the close view of the yard are the best looking parts. The trough, windmill, and fence line in the water check are clear.
- The opening zoom is the wrong zoom. You are inside one corner of Camp 6. The camp map, with names and fences, only appears once you zoom out a step. That map is good. The next step out is noise.
- Camp colour is hard to use for a decision. At the opening zoom the ground is one olive. On the camp map the camps are similar greens.
- The grass bar at 100% next to "3 days left" is the worst readability bug in the game.
- "Storm today, 1 mm" on 2 September is on the year line, next to a rain chip that honestly says 1 mm.
- The Herd locator and the 5 m scale bar overlap after the camera jumps to the trough.

## Afrikaans

The toggle is on the Ranch ops sheet and only translates part of that sheet.

What changed: "2 werkershuise, 0 oop plekke." "Huur 'n plaaswerker." "Koop 'n perd." "Laat gaan." "Rooibok: Gesond." "Niks is stukkend nie." "Lone" and "Rantsoen." The water sentence "Water tel wanneer jy 'n ronde in die droë tyd klaarmaak."

What stayed English: People, Jobs, Horses, Breaks, Money, Build worker house, Check water, Fix fences, Fill lick, Help move herd, Off, the lick names, "Today: Water round done. (done)", "Piet: At the yard", Lick, Diesel, Repairs, Horses, Other, Total, and the whole top bar, aim line, and letters.

The grammar that needs a pass: "2 take oor vandag" wants "vir vandag." "Laat gaan" is dropped into the middle of the wage sentence with no space before it. "/mo" stays on the Afrikaans hire button. The horse toast stayed English and used the id hand-1. Screenshot: `screenshots/11-afrikaans.png`.

## Top 10 fixes

1. Open on the herd, fully on screen, and let the first tip finish before the water card covers the map.
2. Make the herd card lead with camp, head, and days of grass, and stop drawing a full bar when only a few days are left.
3. Put Repair on the breakdown card, next to the price, and show the broken windmill sprite.
4. On a phone, stop the water card, the head count, and the letter chip from covering each other and the menu, and make the speed buttons big enough to tap.
5. Translate the whole Ranch ops sheet, or hide the Afrikaans button until that sheet is done. Fix "take oor vandag" and name the rider.
6. Warn before the last cows and bulls can be sold, and never print Infinity days.
7. Start August on the winter protein lick, the one the prompt already asks for.
8. Start at the camp map zoom, where fences and camp names already work, and stop the furthest zoom from turning the farm into pixels.
9. Let the 287 mm year open the drought choice, or stop telling a new player that drought is the crisis.
10. Label job priorities in words, and make the buy card say 2 worker houses.

Do 1, 2, 3, 4, and 7 in one build. That is the first hour of play. Do 5 as its own text pass. Do 6 with it if the market sheet is already open. Do 8 and 9 after that. 10 is a few labels and can ride with the first build.

## Anything presented as a real fact that looks wrong

- On 2 September the year line said "Storm today, 1 mm. Season 2 mm." A 1 mm day is not a storm. The rain book on 1 August said "No storms recorded yet." Through the year the rain chip stepped up in small daily amounts (1 mm, then 4 mm by 1 October in the dry year). The README still says storms are random. The played year is a flat share of one of three season totals. Screenshot: `screenshots/05-windmill-ok-only.png`.
- The buy card says the yard has 1 worker house. The running farm has 2, and both can be filled on day one.
- The start screen says the job is to keep the herd alive through drought. In the 287 mm year, the dry one of the three census seasons, a careful herd never went under condition 74, and the drought choice never opened. A careless herd died of bare grass in Camp 6 and still never got that choice. The Late rains letter did appear.
- The lick control shows Summer phosphate P12 as the current setting on 1 August, in the late dry, while the game's own prompt says the season wants winter protein.
- "Grass in Camp 6 was about Infinity days" is shown as the reason the herd failed. It is a divide by zero after the head count hits 0.
- The calf crop is fixed. From 88 cows the herd went from 120 to 178 by November with no purchases. Lick, condition, and the three bulls did not change it. The screen never says that this is the Meat Board's about 2012 figure of 65% weaned, so a player cannot tell it is a locked planning number rather than the result of their year.
