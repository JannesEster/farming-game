# Depth batch 2: workers, horses, upkeep

Numbers the game now uses. S means a published source. Anything else is tagged in `src/sim/config.ts` as `assumption, tune by eye, not sourced`.

## Wages and rations

- Agricultural cash wage from 1 January 2026: N$14 per hour. Government Notice No. 218 of 2024, as amended, phasing agriculture from N$10 (2025) to N$14 (2026) to N$18 (2027). NAU summary: https://www.nau.com.na/post/national-minimum-wage-and-farm-workers
- Gazette: https://archive.gazettes.africa/archive/na/2024/na-government-gazette-dated-2024-08-07-no-8409.pdf
- Ordinary hours: 45 a week. Labour Act 2007, section 16. https://www.lac.org.na/laws/2007/3971.pdf
- Monthly hours used here: 45 x 52 / 12 = 195. The 2023 agreement used the same month: N$6/hour or N$1,170 a month. https://economist.com.na/minimum-basic-wage-for-farm-workers-increases-to-n1820-per-month/
- Cash wage in the game: 14 x 195 = N$2,730 a month.
- Ration allowance: N$650 a month if food is not given free. Same 2023 agreement, and NAU says the ration and housing packet still sits on top of the hourly wage. https://www.nau.com.na/_files/ugd/1a8cab_8efb7e53d72a47ffbf3e3e00b81a821a.pdf
- Housing, water and electricity are provided. The wage order says the employer may not deduct the value of housing from the cash wage. The game does not charge a monthly housing fee. Building an extra cottage still uses the existing cottage price.
- The NAU Ox Production 2025 permanent salary of N$2,168.62 stays in config. It is not added on top of the labour share.

The labour line is the higher of the real wage bill (cash plus rations) and the 16% labour share of the scaled Reuben anchor. The wage bill is not added on top of the share. At 13,000 ha and 500 head, four hands cost N$13,520 against a N$14,400 share, so the anchor still describes the total. On the 3,300 ha ranch the share is about N$3,000 a month and two hands cost N$6,760, so the labour line there is the wage bill.

## Horses

No published Namibian sale price for a working stock horse was found. Purchase N$15,000, feed N$450 a month, farrier N$350 a visit, and vet N$800 when a horse goes lame are assumptions. Ask Reuben.

- Farrier interval: about every six weeks on a Namibian farm yard. https://cheetah.org/ccf-blog/ccf-celebrates-international-hoof-care-month/
- A visiting farrier also advertises a five week round. https://www.namibianhorse.com/services/default.html
- The game charges the farrier every second month, which is the six week visit rounded to the game calendar.
- A sound horse walks at 12 km/h, the figure already reserved in config. The herd behind that horse moves at 6 km/h (assumption) instead of 3.5 km/h on foot, and loses less condition.

## Upkeep

- Wind driven pump, about N$750 a year. Diesel driven pump, about N$2,350 a year. Expert interviews in Falk, Lohmann and Napierala, International Journal of the Commons (2012). https://www.thecommonsjournal.org/articles/10.18352/ijc.583
- Windmill care intervals (grease, six month checks, oil change every 18 to 24 months) are in the NAU/NNFU maintenance manual. https://cms.my.na/assets/documents/p1bk4fuusf1u5c18ct128i8a61un56.pdf
- A windmill damaged by elephants is published at N$30,000 to N$50,000. That is not used for ordinary wear. https://conservationnamibia.com/blog/b2021-elephant-auction.php
- Ordinary repair prices (windmill N$4,500, solar N$4,500, trough N$900, reservoir N$2,200, fence section N$1,400, bakkie N$3,800) are assumptions. The 2011 manual's N$6,000 per km to erect a fence is a capital figure from that year, not a 2026 repair price, so it is not used.
- Bakkie diesel is Reuben's 600 L a month on about 13,000 ha, at N$30/L already in config. Litres scale with hectares and with bakkie runs. The litres replace the 18% fuel share. They are not added on top of it.
- Break chance, the cut from preventive checks, and the condition lost on a dry trough are assumptions.
- Default weaned calf crop: 65% of cows. Meat Board livestock sector strategy, about 2012, weaning south of the veterinary cordon if that rate could be reached. Dated national planning. https://the-eis.com/elibrary/sites/default/files/downloads/literature/Namibia%20Livestock%20Producer%20Sector%20Strategy.pdf The NAU 90% calving figure stays the benchmark a good farm aims for. Condition, lick, and bull ratio do not raise the crop, so the game uses 65% and does not climb toward 90%. The 65% is split across September and October. Weaning does not cut it again.
- Bakkie diesel replaces the 18% fuel share. It is not added on top.
- Repairs are the higher of the 10% repair share and the callouts. A callout already paid this month is subtracted, so it is not charged again.
- Horse keep is paid from the 36% other share. Only the part above that share is added. It is not a second bill, and it is not taken off the bill.
- Windmill service N$750 a year and diesel pump service N$2,350 a year are the published care figures. They are not added on top of the repair share. On this ranch the repair share is about N$1,800 to N$2,200 a month.
- Each played year is one of the three Otjozondjupa census seasons, 548, 287 or 503 mm, equally likely. 287 mm is the dry season in that census run, which includes the 2012/13 drought, so a dry year happens one year in three. Totals are not drawn below 287 mm. A 287 mm year is about 36% under the 446 mm mean, enough for the late rains letter and a forage cut. The drought choice card still needs a deficit score of 0.45, about 245 mm, which is below the census floor, so that card cannot appear.

## Balance

Before workers and upkeep, a careful player on the classic ranch earned about twice the yearly bill from year 2 and ended year 5 with about N$2,204,640 cash (`docs/screenshots/fix-batch4/runs.json`). The first pass of this batch, still on a 90% calf crop, ended year 5 at N$2,073,308.

After the Meat Board 65% weaned crop, same ranch, two farmhands and two horses, repairs done, season sales of weaners and culls:

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 653,156 | 551,102 | 323,116 | 117 | 78 | 95.3 | 100 |
| 2 | 805,674 | 481,985 | 329,468 | 127 | 85 | 100 | 100 |
| 3 | 994,798 | 525,488 | 336,363 | 138 | 93 | 100 | 100 |
| 4 | 1,220,249 | 569,845 | 344,395 | 151 | 102 | 100 | 100 |
| 5 | 1,468,835 | 620,169 | 371,582 | 165 | 112 | 100 | 100 |

Opening cash is about N$425,170. Year 5 cash is about N$1,468,835, down from N$2,073,308 before the calf crop change and from N$2,204,640 before this batch. Year 2 income is about 1.46 times the spend, down from about 1.8 and from about 2.0 before the batch. The herd still grows, from 117 head to 165. Score stays 100. The margin is narrower and the farm stays comfortable. It is not a near break-even farm. No further rate was changed, because the prices and the N$90,000 anchor stay as sourced.

Year 5 cost split for that careful run: wages N$65,520, rations N$15,600, labour line N$81,120 (the wage bill, because it is above the share on this herd), lick N$70,918, diesel N$54,828, repairs N$14,446, horses N$15,000 (paid from the other share), other N$99,770.

Careful solo, repairs done, nobody hired:

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 665,889 | 499,163 | 258,444 | 117 | 78 | 63.3 | 79 |
| 2 | 768,164 | 395,031 | 292,756 | 127 | 85 | 40.4 | 56 |
| 3 | 622,975 | 107,235 | 252,423 | 112 | 75 | 21.5 | 31 |
| 4 | 459,745 | 72,081 | 235,311 | 100 | 66 | 6.6 | 14 |
| 5 | 287,116 | 71,693 | 244,323 | 88 | 58 | 1.5 | 6 |

Year 1 does not collapse. Cash stays up and condition is 63. The herd then thins and condition is nearly gone by year 5. The score falls with it. The July letter says a farmhand takes jobs off your hands. A new game still starts with no crew. A version 7 save still loads Piet.

No crew and no repairs (maintenance skipped, breaks left):

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 418,648 | 275,198 | 281,720 | 117 | 78 | 0 | 0 |
| 2 | 191,434 | 71,804 | 299,019 | 104 | 69 | 0 | 0 |
| 3 | -66,254 | 63,829 | 321,516 | 93 | 61 | 0 | 0 |
| 4 | -343,882 | 59,874 | 337,501 | 83 | 54 | 0 | 0 |
| 5 | -640,462 | 53,770 | 350,350 | 74 | 48 | 0 | 0 |

Condition is gone from year 1. Cash is negative from year 3. The herd shrinks. The score stays at 0.

Six farmhands and four horses:

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 280,436 | 551,102 | 695,836 | 117 | 78 | 95.3 | 100 |
| 2 | 267,726 | 481,985 | 494,696 | 127 | 85 | 100 | 100 |
| 3 | 294,610 | 525,488 | 498,603 | 138 | 93 | 100 | 100 |
| 4 | 357,221 | 569,845 | 507,235 | 151 | 102 | 100 | 100 |
| 5 | 440,703 | 620,169 | 536,686 | 165 | 112 | 100 | 100 |

Year 1 spend is above income. Year 5 cash is about N$1,028,000 below the careful run. The wage bill in year 5 is N$196,560 plus rations N$46,800, and that is the whole labour line because it is above the share.

A flatter cost curve (smaller hectare and head exponents) was tried so the small farm would sit closer to the per head anchor. The May weaner cheque then no longer covered the year's bill, so the sale aim became impossible on a fresh farm. The exponents are back at 0.52 and 0.62.

## Questions for Reuben

1. What do you pay for a working stock horse, and what does one eat in a month?
2. What does the farrier charge, and what does a lame horse cost at the vet?
3. What does an ordinary windmill, trough, reservoir, fence section, or bakkie repair cost? The N$30,000 to N$50,000 windmill figure is elephant damage, so it was not used.
4. Do experienced hands get more than the N$14 an hour minimum plus the N$650 ration?
5. The default weaned crop is now the Meat Board 65%. Nothing in the game lets a careful player climb toward the NAU 90% benchmark. Should condition, lick, or bull ratio do that later?
6. Careful play with two hands ends year 5 around N$1.47 million, and year 2 income is still about 1.5 times the spend. Should the bill on a 3,300 ha farm sit higher? The exponents were left at 0.52 and 0.62 so the May cheque can still cover the year.
7. A 287 mm census year now happens one year in three. It is not dry enough to open the drought choice card. Should that card appear in a census dry year, or stay for a year drier than the census, which this game does not draw?
8. The July letter now says a farmhand takes jobs off your hands. A solo repairer is still solvent in year 1 and thin by year 5. Is that warning enough?
