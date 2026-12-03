# Dust & Hooves: full review, 3 December 2026

Reviewed on `main` (commit `791343b`) and on the unmerged zoom branch `cursor/zoom-features-stay-visible-0a10` (PR 29, commit `f4d4ad5`). The long play used a production build of the zoom branch, because that is the latest game. Zoom comparisons also used the live site, which is `main`. No game code was changed.

How it was checked:

- Read the README, TESTING.md, the roadmap, the November fix queue, the integration notes, and the sim config.
- `npm test` on main: 287 tests, 47 files, all passed. On the zoom branch: 293 tests, 48 files, all passed. Both `npm run build` runs succeeded. The built script is about 1.83 MB (about 498 KB gzipped).
- Played in headless Chromium. Desktop 1280x800 and phone 390x844. New game, all four farm cards, tutorial, herd, camp moves, every speed, day length 3, 4 and 5 minutes, rain book, ranch ops, market, animal list, zoom, pan, save and reload, main menu.
- Let one season run from 1 August 2026 to the 1 July 2027 year-end at 3x with the 3 minute day setting. That is 33 game days, about 35 real minutes after the opening, plus the slower first hour of play. The second season did not run. See bug 1.

Screenshots are in `docs/review/shots/`.

## 1. Verdict

It is a handsome ranch you can walk around. It is not yet a game you can sit down and play.

You can buy the Otjozondjupa farm, see individual cattle, send them to another camp, hire a farmhand, sell two tollies, and watch a year tick by. The art at close range is the best part. The trouble is that almost none of those actions have to be done. In the season I played, the herd stayed fat, grass stayed high, nobody died, and the year-end card said **Thriving, 100/100**, while cash fell by about N$330,000 and the rain book recorded 16.5 mm on a farm whose card says 446 mm. The daily job ("run water checks") completes itself. The letters pile up and never leave. A new player opens onto empty grass and is told to tap cattle that are not on screen.

What is missing, in one line: a goal the player can fail, a rain year that matches the grass, and a first minute where the herd, the job, and the buttons are obvious and clickable.

The second season did not start. After "Next season" the clock sat on 1 July, 06:01, and the page stopped answering. There is a console error at that moment (bug 1).

## 2. Top 10 fixes

Ranked by how much they change whether someone has fun and can keep playing. Effort is S (one focused change), M (a few systems), or L (a design pass across the year loop).

1. **Make the year a game, not a score that always passes.** L. Right now both first-year goals are met by doing almost nothing, and unmet milestones do not pull the score down. A player who never moves the herd still gets 100/100. The year needs one clear aim, a way to fail it, and a score that moves when cash, grass, or the herd actually change.
2. **Make camp choice matter.** M. After a full season in one or two camps, grass still read about 90% and the card said "about 81 days of grass left", while the top banner said "1 due to move". Condition climbed from 76 to 94. If staying put is safe, moving camps is a chore. The warning, the days-left number, and the grass on the map have to agree, and staying too long has to cost condition or animals.
3. **Fix the rain the player sees.** M. The farm card says 446 mm. The season I played recorded 16.5 mm by the end of June, then the July reset showed 0 mm. Drought letters started in November on that tiny total. Soil moisture is scaled up for the short months, but the rain book and the drought check use the unscaled millimetres. The player is told there is a drought while the veld stays green. Use one rain figure for the book, the warning, and the grass.
4. **Open on the cattle, and make "Herd" clickable.** M. The first view is empty sand at a 10 m scale. The tutorial says "Tap the cattle once." The cattle are off the right edge. The Herd button is drawn on top of the map but clicks fall through it onto the ground (`pointer-events` is not turned on for that button, and the HUD root ignores clicks). Same on the phone. Zooming out does find them. A new player should not have to discover that.
5. **Stop the letter pile.** S. By March the right edge is a stack of Farm diary, Urea in the rain, Calving, Switch the lick, Drought building, and Rest this camp, many of them repeated. They cover the map and the News button. They never go away. Keep a short list, or a badge with a count, and drop the old ones.
6. **One status line, and let the player close it.** S. Two full-width bars sit under the top bar from the first second: the season line ("Late dry. No rain since 1 Jul. Season 0 mm. 0 camps resting, none due to move.") and the daily goal ("Keep the herd drinking: run water checks today."). The season line and the rain book close button do not receive clicks, same cause as the Herd button. The rain chip in the top bar does open the book, and then you cannot close it by pressing X. "Water checks", "Late dry", and "0 camps resting" are not explained. On 1 August every camp has `restDays` 0, so the line says nothing is resting even though eight camps are empty.
7. **Put the real decisions on screen, and confirm big spends.** M. Ranch ops opens on "Hire" and "Build worker house". The work grid and the lick, pump, bakkie, and maintenance controls sit below the fold. On a phone the minimap covers the bottom of the panel, so "Fix fences" is cut in half and the cost levers are off screen. Hire is N$2,169 a month, the house is N$48,500, solar is N$42,000. One tap spends them. Cash went from N$425k to N$335k the same morning, with no "are you sure". The market sheet has the same problem: after a sale the class name scrolls away and you are left looking at "ive." and "neifers."
8. **Save the clock the player can see.** S. At 3x the top bar reached 13:34. Reload, then Continue, restored 07:35. The hour on screen is not written until the next dawn or the next button that saves. A refresh throws away the morning.
9. **Tell the truth on the year card, and let the next season run.** M. The card said Thriving, 100/100, and "Cash N$-330,413" (the minus sign is in the wrong place). The season ledger said income N$0, spend N$0, because it only looks at the month that just opened. "Rest a camp" was not met, and it cannot be met in this season: a year is 36 game days and a full rest is 42. Pressing Next season threw `Cannot read properties of undefined (reading 'sys')` and the clock never left 1 July 06:01.
10. **Teach the first five minutes in the words on the buttons.** S. The tutorial says "Tap Fast". The buttons are Pause, 1x, 2x, 3x. The README and TESTING.md say F is fast and 1, 2, 3 are pause, play, fast. In the build, 1 is pause, 2 is 1x, 3 is 2x, 4 is 3x, and F does nothing. Merge PR 29 as well: at zoom 0.22 the branch shows tree canopies and a gate tick where the live site is a flat orange field, but the opening zoom (0.75 on desktop, 0.53 on the phone) is still the frame people actually see, and it still hides the herd.

## 3. Bugs

Each one was seen in the browser unless the note says it was read from code.

### 1. Second season never starts

Steps: play to 1 July (the year card appears on its own). Press Next season.

Seen: the card closes, the date reads 1 Jul 06:01, 3x looks selected, and the clock does not move. The console reports `Cannot read properties of undefined (reading 'sys')`. About 17 minutes later the page was still on 06:01 and had stopped answering. Screenshot: `shots/20-july-frozen.png`.

### 2. Herd button, season banner, and rain book X do not take clicks

Steps: start a game. The cattle are off screen and a "Herd" chip sits on the right. Click it. Also open the rain book from the "No rain" chip and click the X. Also click the blue season bar.

Seen: the click lands on the map. The toast says "Tap the herd first." The rain book stays open. Cause: `#hud-root` is `pointer-events: none`, and `.herd-locator`, `.year-line`, and `.rain-book` never turn clicks back on. The rain chip works because it sits in the top bar, which does take clicks. Screenshots: `shots/05-first-view-no-cattle.png`, `shots/08-rain-book.png`.

### 3. First view does not show the herd or the homestead

Steps: buy the Otjozondjupa farm, name the farmer, wait for the map.

Seen: sand, trees, a 10 m scale bar, the two banners, and the tutorial. No house, no cattle, no camp name. Zoom was 0.75 on desktop and 0.53 on the phone. The opening frame is then forced up to `readableCampZoom` (desktop tile target 48 divided by tile width 64), so the yard and the herd fall outside the view. Scrolling the wheel out does reveal the whole farm. Screenshots: `shots/05-first-view-no-cattle.png`, `shots/07-herd-after-finding-it.png`.

### 4. Refresh loses hours

Steps: let the clock run at 3x with no other clicks. Note the time (this run reached 13:34). Reload. Press Continue.

Seen: the farm came back at 07:35, the time of the last button press that saved. Cash and camp were right. The hour on screen is ahead of the save until the next dawn.

### 5. Letters stack forever and repeat

Steps: play through a few months. Do not dismiss the corner notes (there is no clear way to clear the stack).

Seen: by 1 September one "Farm diary" chip. By 1 November, Calving and Farm diary are duplicated. By 1 March the right side is a column of repeats covering the trees and the News button. Titles included Farm diary, Urea in the rain, Calving, Switch the lick, Drought building, Rest this camp. Screenshot: `shots/18-letter-pile.png`.

### 6. Year card hides the loss and mis-formats the money

Steps: reach 1 July.

Seen: "Farm rating: Thriving. Score 100/100." Both goals marked yes (condition 94.4, herd +18). Cash line reads `Cash N$-330,413`. Ledger reads income N$0, spend N$0, net N$0. The two unpaid milestones are a dot, not a penalty, and the score is still 100. "Windmill and troughs are on the farm" is ticked because those objects exist at the start, not because the player did anything. Screenshot: `shots/19-year-end.png`.

### 7. Season rain does not match the farm card or the grass

Steps: note the farm card (446 mm). Play August to June. Read the rain chip and the season bar.

Seen: 0 mm through most of the dry months, 0.4 mm in October, 14.6 mm by February, 16.5 mm at the end of June. November already showed a "Drought building" letter. Grass on the occupied camp stayed around 80 to 91% and condition rose the whole time. In code, `dailyRainMm` spreads the monthly mean across a 31 day month, but the calendar only plays 3 days. `seasonRainMm` adds those small days. Soil moisture multiplies the same rain by about 10 (`ecologyScalePerGameDay(3, 30)`). The book and the drought score never get that multiplier. This is an internal mismatch, not a claim about real Otjozondjupa rainfall. The 446 mm figure on the card should be checked against whatever the sim actually totals. Screenshot: `shots/23-november-grass.png`.

### 8. Sale sheet cuts off its own words, and a refused sale is only "not enough animals"

Steps: open Sell / market. Choose Tollies, 2 head, Auction, Confirm sale. Then choose Pregnant heifers, 2 head, Confirm sale.

Seen: a good sale shows the toast "Rounding up stock for the kraal." and the quote "32.00 N$/kg live, about N$13,103 after levies (2 of 5 head)." The next morning cash had risen by that amount (N$335k to N$348k) and the head count in the save went from 120 to 118. The map did not show a truck or a receipt unless you were already at the yards. The "120 head" label stayed up while the round-up was still going. A refused sale prints "not enough animals" in the quote, in the status line, and in the toast, and the class name has scrolled off the top of the panel ("neifers."). Screenshots: `shots/12-sale-started.png`, `shots/12b-sale-refused.png`, `shots/12c-sale-paid.png`.

### 9. Phone menu and phone market collide with the banners

Steps: on 390x844, open the top-right menu. Then open Sell / market with the herd off screen so the Herd chip is showing.

Seen: the menu is translucent. "Sell / market" is grey and sitting on top of the season bar. Ranch ops is readable. The market quote is covered by the Herd chip. The ranch panel's work grid runs under the minimap. Screenshots: `shots/21-phone-menu.png`, `shots/11-market-phone.png`, `shots/10-ops-phone-cut-off.png`.

The phone top bar itself is fine. It wraps onto a second row (date and cash, then the speeds). It is tall, so the two banners start lower, but the buttons are not drawn on top of each other.

### 10. Tolly weights disagree inside the game

Steps: open the herd card, filter "Tollies over 300 kg", tap a row.

Seen: Tag 209, "Tolly. 312 kg." The market classes treat a stoor as starting at 300 kg (`config.cattle.tollyWeightMaxKg` is 299). The animal generator allows a tolly up to 348 kg (`step3cConfig.tollyWeightMaxKg`). The filter asks for tollies over 300 kg, which the market table says cannot exist. Do not pick a new number here. The two tables need to be the same one. Screenshot: `shots/13-animal-detail.png`.

### 11. Keyboard help is wrong

Steps: click the map, press 1, 2, 3, 4, F, and Space.

Seen: 1 pause, 2 is 1x, 3 is 2x, 4 is 3x. F did not change the speed. Space did not pause while focus was still on the panels. The README says Space pauses, F is fast, and 1, 2, 3 are pause, play, and fast. TESTING.md says the same about 1, 2, 3. There is no Fast button for the tutorial step "Tap Fast".

### 12. Mid zoom on the live site has no camp name

Steps: on https://jannesester.github.io/farming-game/ (this is `main`, without PR 29), zoom out, then zoom part way back in.

Seen: the whole farm is readable (names, fences, gate ticks, "120 head"). The in-between frame is orange ground, speck trees, one thin fence, and no camp name, with the herd off screen. The zoom branch at 0.22 keeps tree canopies and a gate tick. In the frame I shot, the camp name was still missing because the herd was off to the left. Whole-farm zoom on the branch looks like the live site. Screenshots: `shots/17-live-zoom-mid.png`, `shots/15-zoom-022-branch.png`, `shots/16-zoom-out-branch.png`, `shots/22-phone-zoom-out.png`.

Pinch zoom was attempted with two touch points in this headless session. Zoom did not change (desktop stayed 0.75, phone stayed 0.53). That is not evidence about a real phone. The wheel zoom did work: desktop ran from 0.011 at the widest to 1.5 at the closest.

### Other things checked that worked

- Start screen, three empty slots, Continue disabled until there is a save. New game replaces the highlighted slot. The phone start screen fits.
- Four offers. Otjozondjupa and Omaheke can be bought. //Karas sheep and Khomas mixed say coming soon and the buy button stays off. The picker opens on card 3 of 4, the first playable one, so the locked cards are easy to miss.
- Naming the farmer works. The name field in the menu works.
- Pause holds the clock. Over 12 real seconds, 1x moved the clock about 54 minutes (a 4 minute day is 240 seconds, so one daylight hour is about 13 seconds). 2x and 3x were about twice and three times that.
- A neighbour camp move from the minimap shows "Move here" and the herd does leave. Homestead taps are not a camp.
- Hiring Piet, the work grid, lick, pump, bakkie runs, and maintenance all change the save. "Farmhand set to check water." appears as a toast.
- Animal list, a single animal card, and "No animals are out" on Round up.
- Main menu keeps the save and returns to the start screen.
- No page errors during ordinary play. The only console error was bug 1, at the year boundary.

## 4. UX and onboarding

The start card is clear: Dust & Hooves, a purse of N$2,750,000, three slots, New game and Continue. That is a good first screen. Screenshot: `shots/01-start-desktop.png`, `shots/02-start-phone.png`.

The farm card is the next good screen, then it gets muddy. "1 borehole(s), 1 windmill(s), 1 solar" is hard to read. The preview is a flat block map with the caption "Isometric camps". Locked cards are real listings you cannot buy, which is fine if the player can see them. Screenshot: `shots/03-offer-otjozondjupa.png`, `shots/04-offer-karas-locked.png`.

There is no loading screen. After a refresh the start card was up in well under a second on this machine, with the script already cached. A cold visit has to pull a 1.8 MB script and there is nothing on the page while that happens. The HTML shell is only the game div.

The first five minutes, without help:

1. You are told to tap the cattle. They are not in view (bug 3).
2. The Herd chip looks like the way back and does not work (bug 2).
3. Two banners talk about water checks, late dry, and camps resting. Nothing on screen says what a water check is or how to do one. The goal often flips to "Goal done" on its own once the farmhand exists, or because condition was already above 55.
4. The tutorial's "Fast" button does not exist (bug 11).
5. Time starts moving as soon as you press Got it, even while you are still looking for the herd. The tip says time stays paused while the tip is open. That part is true. The moment you close it, the day runs.
6. If you never select the herd, a reload can bring the same tip back and pause the farm again. Tutorial progress is written to its own localStorage key, and the slot save is only updated on the next dawn or the next button that saves. Those two copies drift.

Words that need a plain gloss the first time they appear: water check, lick, tolly, stoor, ox, boskos, Late dry, camps resting, due to move. The animal card is a good example of plain language once you get there ("Tolly. 312 kg. Condition good (74). With the herd."). The top of the screen is not.

Close zoom is a pleasure. You can tell cows, calves, and trees apart, and the 5 m scale bar matches the animals. The two banners cover the top of that view, including the "120 head" label. Screenshot: `shots/14-zoom-in.png`.

The README still says the animals on the map are a marker for the whole herd, not one picture per head. At the opening zoom and closer, they are one sprite per head. The "120 head" tag is extra, and it is useful. At the whole-farm zoom they collapse to that tag, which is right.

## 5. Game design

**Goal.** The only score is the July card. The goals are "condition at 55 or better" (you start at 76) and "more cash or more cattle than you started" (calves arrive in September and October without a decision). There is no win. There is a game-over screen in the code for bankrupt and for a lost herd. This run never saw it.

**What a season actually did.** Bought the farm with N$425,170 left in the purse (the card's "left in purse", not the N$250,000 in the README). Spent N$48,500 on a worker house and N$42,000 on solar the first morning. Sold 2 tollies for about N$13,103. Then the cash fell by about N$21,300 in September and October and about N$23,300 a month after that, on the first of the month. Head count went 120, then 118 after the sale, then 128 in September, then 138 in October, and stayed 138 through June. Condition rose every month to 94.4. Deaths 0. Escapes 0. Rain 16.5 mm for the whole season. End cash N$94,757.

**Decisions.** The real levers (lick, pump, maintenance, who to sell) work when you find them, and the game does react: winter urea plus a shower produced "Urea in the rain". That is a good letter. It is buried in the pile. Camp moves work, and nothing bad happened when the herd sat in one camp for months. The daily goal does not ask for a choice.

**Pacing.** At the default 4 minute day, 1x, a game day is 4 real minutes and a month is 12, because a month is 3 game days. A July-to-June year is about 36 game days, roughly two and a half hours at 1x, about 48 minutes at 3x. The 3 minute day setting at 3x, which is what the long run used, is one real minute per game day and three per month. That is still a lot of watching, because a month contains one bill and almost no decision. Night is the shorter third of the day, so nights flick past. Pause, 1x, 2x, and 3x all behave. None of them creates "one more day". There is nothing you are in the middle of.

**Failure and getting stuck.** You do not go broke in year one from the monthly bill alone. N$95,000 was left on 1 July. At the same bill, the cash runs out a few months into the next season if nothing is sold. That second season did not actually run (bug 1), so this is the bill extended, not a second year I watched. The code ends the game at N$20,000 below zero, or sooner if a farmhand is hired, cash is already negative, and payday is within 3 days. Game over deletes that save slot. There is no loan, no sell-to-survive prompt that forces itself, and no way back onto the same farm. The herd-lost rule fires when head count is 0 or condition is 1 or below. Condition only went up in this run, so that rule was not tested in play.

**Exploits.** Sitting in one camp all year is the winning strategy under the current numbers. Calves are free head count, and head count is what passes the second goal, so the score rewards the thing that also raises the feed bill. The "sell before the dry pinch" milestone only ticks if cash is under 95% of the start and head count is under 120 at the same time, so a normal sale plus a growing herd never earns it. "Keep water running" is true as soon as a day passes, because the farm already has a windmill and a trough.

**Needs checking, not a new number from me.** The game calls May, June, and July "Early dry" and August, September, and October "Late dry". Whether August should say late dry is a wording check. The 446 mm on the card and the 16.5 mm in the season are both the game's own figures. They disagree with each other. The tolly and stoor kilogram lines disagree with each other. I am not proposing replacement prices or rainfall.

## 6. Code health

The split is right in outline. `src/sim` holds the rules and does not import Phaser. `src/render` draws. `src/integration` owns the phase machine (start, picker, playing, year end, game over), the three save slots, and the tutorial. `src/picker` is the buy screen. Tests cover the pasture maths, rain draws, moves, sales quotes, and a thin pass over the flow. That is why 287 tests can pass while the year card, the letter stack, and the Herd button are wrong. Those live in the scene and the CSS.

`src/render/FarmScene.ts` is about 5,800 lines. It steps the clock, runs the day, draws the farm, owns the camera, and mounts both sheets. The integration doc still describes a thinner art layer, and it still says the save format is version 2. The code's save version is 4.

A few sim files import render constants (`herdMotion.ts`, `generate.ts`, `cattleYard.ts` import `worldScale` or the cow length). The rule "sim does not import Phaser" holds. The rule "sim does not know about drawing" does not. Yard geometry lives on the render side.

Dead or leftover:

- `MOVEMENT_KMH.horse` and `.bakkie` are documented as unread.
- `saveGame` in `src/sim/persist.ts` is marked deprecated. Slots are the real save. The old key is still migrated.
- `buildMonthEndSummary` and the story month-end bus event have no caller. The diary the player sees is the card queued by `closeMonth`.
- Hire exists on both the market sheet and the ranch sheet.
- The capture bridge (`?playtest=1` or `?capture=1`) can move the herd, open cards, and rewrite tutorial state. It is how screenshots are taken. It is also a way to desync a live game if it is left on.

Risky spots:

- Game over calls `clearSlot`. A lost run cannot be loaded.
- `isHerdLost` treats condition at or below 1 as a wipe. The year-end flag only looks at head count. Those are different tests.
- Tutorial state is in the slot and in `farming-game-tutorial-v1`. They update at different times (bug in section 4).
- An old tile save is replaced wholesale by a newly generated farm. That is data loss by design, and the player only gets a hint.
- `keepWaterRunning` and `sellBeforeDrought` in `detectMilestones` do not mean what their labels say (section 5).

Performance: every frame places one sprite per head (138 by the end of the year) and, on the metre map, refreshes camp paint and fences. Fence redraw bails out when nothing changed, but the cow loop does not. This session's software renderer sat near full tilt, and after the year-end error the page stopped answering. A normal GPU will do better. The cost is still tied to head count, and the herd only grows.

Test gaps that match the bugs above: no test that the Herd chip and the rain book receive clicks, no test that a reload keeps the hour, no test that season rain over a 3 day month is in the same ballpark as the monthly table, no test that the year score falls when cash falls, no test that Next season resumes the scene. The zoom branch adds `zoomReadability.test.ts`. Main does not have it.

## 7. Order of work

**Batch 1. A person can start and come back.**
Herd button, season bar, and rain book clicks. Opening camera on the cattle and the house. Letters collapse. Clock saved as it moves. Tutorial text and the README keys match the buttons. The year-end scene error, so Next season actually continues. Merge PR 29 for the mid-zoom trees and gates, and do not treat that as the opening-view fix.

**Batch 2. A year tells the truth.**
One rain number for the book, the drought letter, and the grass. Grazing pressure so that staying in a camp shows up in grass and condition, and so the "days left" line matches the "due to move" line. Ranch and market panels that show lick, jobs, and the sale class without scrolling under the minimap, plus a confirm on the house and the solar spend. Year card that shows the year's cash and the year's rain, with the minus sign in the right place, and a score that can be lower than 100.

**Batch 3. A game.**
One aim for the season that you can miss. A failure that does not delete the only save, with a way to sell or cut costs before it is final. Daily work that waits for the player (a water round you can see finished, a lick change, a sale) instead of a goal that ticks itself. After that, the second season is worth playing, because the first one will have changed the farm.

## What I would not change yet

The close-up cattle, the camp colours on the whole-farm view, the minimap, the three save slots, and the plain animal card. Those already feel like a place. The work is to make the year ask something of the person standing there.
