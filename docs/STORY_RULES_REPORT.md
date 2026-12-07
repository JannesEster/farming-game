# Story / economy rules (STORY agent)

Numbers are defined in `src/sim/config.ts` unless computed in `economy.ts`. **S** = sourced from NAU Enterprise Budgets 2025 or Reuben (12 Nov 2026). **A** = gameplay assumption. **TODO** = not yet sourced.

## Sources index

| Item | Value | Source |
|------|-------|--------|
| Farm hand salary | N$2,168.62/mo | NAU Ox Production 2025, permanent employee salary |
| Diesel (game) | N$30/L | Reuben Nov 2026 (~N$18k/mo for 600 L); NAU sheet N$21.36/L |
| Summer lick blend | N$7.68/kg | NAU Ox, Futterfos+salt; intake 120 g/head/day, 5 mo |
| Winter lick blend | N$5.51/kg | NAU Ox, Beesmix+urea+salt; intake 200 g/head/day, 7 mo |
| Lick $/head/mo (scaled) | N$31.25 | NAU feeds N$183,036/yr ÷ 488 ÷ 12 |
| Vaccines $/head/yr | N$155.5 | NAU Medicine & Veterinary N$75,876/yr ÷ 488 |
| State vet admin | N$150/mo | Reuben: state vets; NAU private visit N$9,815/yr as ceiling |
| Meat Board levy | 0.7% | NAU marketing Meat Board levy |
| LLPBN schedule (ref) | 0.6% | Prior lesson; retained in docs only |
| Auction commission | 6% | NAU marketing commission |
| NCA grading | N$16.85/head | NAU grading & inspection |
| Open heifer slaughter | N$28/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Pregnant heifer slaughter | N$34/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Tolly wet season (Dec to Apr) | N$38/kg live | Jannes band N$32 to 38; **TODO** confirm mapping with Reuben |
| Tolly dry season | N$32/kg live | Jannes band; **TODO** confirm mapping with Reuben |
| Stoor (300 to 399 kg) | N$37/kg live | **TODO** confirm with Reuben; between tolly and ox |
| Ox from 400 kg | N$40/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Ox 401 to 600 kg (NAU ref) | N$40.17/kg live | NAU live marketing |
| Lean cow 301 to 500 kg | N$27.90/kg live | NAU live marketing |
| Calf 1 to 350 kg | N$33.50/kg live | NAU live marketing |
| Bull 501 to 600 kg | N$33.93/kg live | NAU live marketing |
| Running cost anchor | N$90,000/mo | Reuben: ~N$90k/mo, 13,000 ha, ~500 head |
| Ox enterprise total | N$896,656/yr | NAU 7,500 ha, 488 cattle |
| Insurance (farm) | N$37,585/yr | NAU Insurance & Licenses |
| Reuben diesel use | 600 L/mo | Reuben estimate (two farms) |
| Boskos cash price | **TODO** | Proxy N$5.5/kg from Reuben lick N$5,000 to 7,000/t |
| Camelthorn pods price | **TODO** | Gathered; modelled at zero cash |
| Transport loaded km | N$49 to 51/km | NAU abattoir transport lines |
| Carcass A/AB/B | N$61.86 to 62.43/kg | NAU abattoir (not used; game sells live) |

## Starvation and consequences (`consequences.ts`, `config.story`)

| Rule | Value | Source |
|---|---|---|
| Poor-feed intake ratio | 0.18 | A |
| Poor-feed grazable fraction | 0.08 | A |
| Warning ladder (days) | 5 / 12 / 21 | A |
| Weight loss starts (day) | 8 | A |
| Daily weight loss (kg) | 1.2 | A |
| Min average liveweight | 320 kg | A |
| Breeding min / resume condition | 45 / 55 | A |
| Deaths start (day) | 28 | A |
| Death max condition | 12 | A |
| Daily death rate at critical | 0.012 of herd | A, TODO vs NSA starvation share |

## Year cycle (`seasonCycle.ts`, `config.calendar`)

| Rule | Value | Source |
|---|---|---|
| Season year start | 1 Jul | S, Atlas |
| Rain months | Nov to Apr | A label |
| Calving months | Sep to Oct | S, namibian-livestock |
| Weaning month | May | S |
| Weaner sale months | Apr to Jun | S |
| Weaned calf crop | 65% of cows, split across Sep and Oct. Weaning does not cut it again | S, Meat Board about 2012, dated national planning. NAU 90% is the benchmark and is not applied. No condition, lick, or bull lever climbs toward it |

Month-end card lists labour, lick, diesel, repairs, other (from `economy.monthlyOperatingCosts`).

## Cattle classes (`cattleClasses.ts`, `config.cattle`)

| Rule | Value | Source |
|---|---|---|
| Tolly liveweight | 180 to 299 kg | Jannes and Reuben, farm data, 12 Nov 2026 |
| Stoor liveweight | 300 to 399 kg | Jannes and Reuben, farm data, 12 Nov 2026 |
| Ox liveweight | 400 kg to 600 kg | 400 kg from Jannes and Reuben. 600 kg is the top of the NAU 401 to 600 kg live class. |
| Weaning split | 50% heifers, 50% tollies | Jannes and Reuben, farm data, 12 Nov 2026 |
| Youngstock gain when fed | 0.45 kg/day | A |
| Heifer joins as cow | After first calving | Jannes and Reuben, farm data, 12 Nov 2026 |
| Heifer pregnancy fraction | 0.60 of open heifers each August | A. Not the NAU cow benchmark. Raised from 0.35 so kept heifers can join the cow herd. |

Weight gates move tollies to stoors at 300 kg and stoors to oxen at 400 kg once per fed day.

## Prices and sales (`economy.ts`, `config.economy`)

| Rule | Value | Source |
|---|---|---|
| Open heifer | N$28/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Pregnant heifer | N$34/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Tolly (wet Dec to Apr) | N$38/kg live | Jannes band; **TODO** wet/dry mapping with Reuben |
| Tolly (dry) | N$32/kg live | Jannes band; **TODO** wet/dry mapping with Reuben |
| Stoor | N$37/kg live | **TODO** confirm with Reuben |
| Ox | N$40/kg live | Jannes and Reuben, farm data, 12 Nov 2026 |
| Lean cow | N$27.90/kg live | S, NAU |
| Calf out of hand | N$33.50/kg live | S, NAU calves |
| Bull | N$33.93/kg live | S, NAU bulls |
| Default weaner weight | 220 kg | A |
| Meat Board levy | 0.7% | S, NAU |
| Auction commission | 6% | S, NAU |
| NCA grading fee | N$16.85/head | S, NAU |
| Live export levy | 1.0% | S, LLPBN schedule |
| Feedlot factor | 1.03 | A |
| Condition price factor | 1 to 0.55 | A gameplay curve |

## Monthly costs (`economy.ts`)

Scaled from Reuben anchor (N$90,000/mo at 13,000 ha and 500 head) using:

`scale = (ha/13000)^0.52 × (head/500)^0.62`

Shares follow NAU Ox Production cost mix (labour 16%, lick 20%, diesel 18%, repairs 10%, other 36%). Those shares are the whole running-cost anchor. The other share already includes vet and vaccines, so the NAU medicine line (N$155.50 a head a year) and the N$150 a month state vet admin are not added on top. The labour line is the higher of the wage bill and the 16% share. Bakkie litres replace the diesel share. Repairs are the higher of the repair share and callouts, and a callout already paid is not charged again. Horse keep is paid from the other share. Only the part above that share is added.

| Example | Monthly total (approx) | Source |
|---|---|---|
| 13,000 ha, 500 head | N$90,000 | Reuben anchor |
| 3,300 ha, 120 head | N$15,000 to N$22,000 | Scaled (plausible starter) |
| 7,500 ha, 488 head (NAU) | N$75,000/yr÷12 ≈ N$75,000 | NAU reference (not anchor) |

Housing for farmhand is provided (S), not modeled as cash.

## Drought (`drought.ts`, `config.story`)

| Rule | Value | Source |
|---|---|---|
| Watch window | Nov to Apr | A |
| Deficit warn | 25 mm below expected cumulative | A |
| Choice month | February | A |
| Quick sell tollies | 8 head @ N$27.90/kg | S-ish, NAU lean cow live |
| Boskos intake | 0.2 kg/head/day | Reuben cattle 150 to 250 g/day |
| Camelthorn pods | 0.03 kg/head/day | Reuben drought practice; **TODO** price |
| Boskos cost | head × days × kg × N$5.5/kg | **TODO** boskos price; Reuben lick/t proxy |
| Supplement days | 30 | A |

## Workers, horses, and upkeep (`depth2.ts`)

Save format is 8. A version 7 save loads with one farmhand (Piet) and no horse. A new game still starts with an empty crew. A careful solo player who repairs and hires nobody is solvent in year 1. Condition then falls if they never hire.

| Rule | Value | Source |
|---|---|---|
| Cash wage | N$2,730/month | S, N$14/hour from 1 Jan 2026, 45 hours a week, 195 hours a month |
| Rations | N$650/month | S, 2023 farm agreement, still required |
| Housing | Provided, not a cash deduction | S, wage order and NAU Jan 2026 note |
| NAU 2025 salary line | N$2,168.62 | Kept in config. Not added on top of the labour share |
| Jobs a day | 2 per farmhand, 1 for the farmer alone | assumption, tune by eye, not sourced |
| Labour line | The higher of the wage bill and the 16% share | Not added together. On 3,300 ha the wage bill is higher. At the 13,000 ha anchor the share is higher |
| Horse buy | N$15,000 | assumption, tune by eye, not sourced |
| Horse feed | N$450/month | assumption, tune by eye, not sourced |
| Farrier | N$350 every second month | Cost is an assumption. Six week interval is sourced |
| Horse vet when lame | N$800 | assumption, tune by eye, not sourced |
| Windmill service | N$750/year | S, commons study |
| Diesel pump service | N$2,350/year | S, same study |
| Ordinary windmill repair | N$4,500 | assumption, tune by eye, not sourced |
| Bakkie diesel | 600 L/month at 13,000 ha, N$30/L | S, Reuben. Scales with hectares and runs |
| Weaned calf crop | 65% | S, Meat Board about 2012, dated national planning. NAU 90% benchmark is not applied |

A careful crew of two hands and two horses stays solvent. Year 5 cash is about N$1.47 million, down from about N$2.07 million on the 90% crop, and the herd still grows. No crew and no repairs drops condition to 0 in year 1 and the cash goes negative. Six hands cost more than the labour share and end with much less cash. Details and links are in `docs/sources/depth-batch2.md`.

## Tests

`cattleClasses.test.ts` (weight gates, heifer calving, tolly season, migration), `economy.test.ts` (scale + prices), `yearPlay.test.ts` (year 1 break-even band), `consequences.test.ts`, `seasonCycle.test.ts`, `drought.test.ts`, `persist.test.ts`.

## Phone screenshots

Captured via `npm run capture-artifacts`: story-phone month/drought/market cards (CI/agent runs).
