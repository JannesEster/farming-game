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

The labour line is the higher of the real wage bill (cash plus rations) and the 16% labour share of the scaled Reuben anchor. Extra hands above that share are the only labour added on top. At 13,000 ha and 500 head, four hands cost N$13,520 against a N$14,400 share, so the anchor still describes the total.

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
- Calving stays on the NAU 90% benchmark. Meat Board planning for the herd south of the veterinary cordon fence put weaning near 65% if that rate could be reached. https://the-eis.com/elibrary/sites/default/files/downloads/literature/Namibia%20Livestock%20Producer%20Sector%20Strategy.pdf That 65% is not applied.

## Balance

Before this batch, a careful player on the classic ranch earned about twice the yearly bill from year 2 and ended year 5 with about N$2,204,640 cash (`docs/screenshots/fix-batch4/runs.json`).

After, same ranch, two farmhands and two horses, repairs done, season sales of weaners and culls:

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 702,386 | 596,280 | 319,064 | 132 | 78 | 95.3 | 100 |
| 2 | 979,202 | 609,842 | 333,026 | 144 | 85 | 100 | 100 |
| 3 | 1,299,449 | 660,165 | 339,918 | 157 | 93 | 100 | 100 |
| 4 | 1,665,393 | 717,309 | 351,365 | 172 | 102 | 100 | 100 |
| 5 | 2,073,308 | 786,383 | 378,468 | 188 | 112 | 100 | 100 |

Year 2 income is about 1.8 times the spend, down from about 2.0. Year 5 cash is about N$131,000 lower than the old careful run. The herd still grows. Score stays 100.

Year 5 cost split for that careful run: wages N$65,520, rations N$15,600, labour line N$92,791 (the share is higher than the wage bill, so the owner's time still fills the share), lick N$78,650, diesel N$54,828, repairs N$16,056, horses N$15,000, other N$112,314.

No crew and no repairs (maintenance skipped, breaks left):

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 427,624 | 299,718 | 297,264 | 132 | 78 | 0 | 12 |
| 2 | 220,422 | 109,518 | 316,719 | 107 | 69 | 0 | 19 |
| 3 | -40,095 | 65,480 | 325,997 | 94 | 61 | 0 | 17 |
| 4 | -324,111 | 55,379 | 339,395 | 84 | 54 | 0 | 42 |
| 5 | -625,062 | 51,622 | 352,573 | 75 | 48 | 0 | 42 |

Condition is gone from year 1. Cash is negative from year 3. The herd shrinks.

Six farmhands and four horses:

| Year | Cash | Income | Spend | Head | Cows | Condition | Score |
|---|---|---|---|---|---|---|---|
| 1 | 344,666 | 596,280 | 676,784 | 132 | 78 | 95.3 | 100 |
| 2 | 473,562 | 609,842 | 480,946 | 144 | 85 | 100 | 100 |
| 3 | 648,169 | 660,165 | 485,558 | 157 | 93 | 100 | 100 |
| 4 | 866,873 | 717,309 | 498,605 | 172 | 102 | 100 | 100 |
| 5 | 1,127,548 | 786,383 | 525,708 | 188 | 112 | 100 | 100 |

Year 1 spend is above income. Year 5 cash is about N$946,000 below the careful run. The wage bill in year 5 is N$196,560 plus rations N$46,800, and that is the whole labour line because it is above the share.

A flatter cost curve (smaller hectare and head exponents) was tried so the small farm would sit closer to the per head anchor. The May weaner cheque then no longer covered the year's bill, so the sale aim became impossible on a fresh farm. The exponents are back at 0.52 and 0.62.

## Questions for Reuben

1. What do you pay for a working stock horse, and what does one eat in a month?
2. What does the farrier charge, and what does a lame horse cost at the vet?
3. What does an ordinary windmill, trough, reservoir, fence section, or bakkie repair cost? The N$30,000 to N$50,000 windmill figure is elephant damage, so it was not used.
4. Do experienced hands get more than the N$14 an hour minimum plus the N$650 ration?
5. Should weaning move toward the Meat Board 65% planning figure, or stay with the NAU 90% calving and the current weaning fraction?
6. The careful margin is still wide because sale prices and a 90% calf crop beat the N$90,000 anchor on this smaller herd. Should the bill on a 3,300 ha farm sit higher, even if the May cheque no longer covers that bill by itself?
