/**
 * Every gameplay number and every feel number for the prototype lives here.
 * S means the figure is sourced from the Namibian farm lessons (sometimes rounded).
 * A means it is an assumption for play. Do not present A numbers as farm facts.
 * Simulation code reads these fields. It does not keep its own copies.
 */

/** Side length, in tiles, of the ranch before the property area was tripled. */
export const PREVIOUS_MAP_TILES = 76;
/** Property area is 3 times that ranch. Each side grows by about 1.73. */
export const FARM_AREA_SCALE = 3;
/** 76 * sqrt(3), rounded. (132 / 76) squared is about 3.02, close to 3. */
export const FARM_MAP_TILES = Math.round(PREVIOUS_MAP_TILES * Math.sqrt(FARM_AREA_SCALE));
/**
 * Multiply an old per-tile chance by this to keep about the same count
 * on the larger map. 76 squared over 132 squared.
 */
export const VEGETATION_COUNT_SCALE =
  (PREVIOUS_MAP_TILES * PREVIOUS_MAP_TILES) / (FARM_MAP_TILES * FARM_MAP_TILES);
/**
 * Bushes share the tree random stream, so a pure area scale left too many bushes.
 * 0.62 was tuned with the tree chances below. Assumption.
 */
export const BUSH_COUNT_TRIM = 0.62;

function tilesFromPrevious(previous: number): number {
  return Math.max(1, Math.round((previous * FARM_MAP_TILES) / PREVIOUS_MAP_TILES));
}

/**
 * Kilometres per hour for each way of getting around.
 * Cattle are 3.5. The farmer and a hired worker are 5 on foot.
 * A sound horse is 12. The farm bakkie on a track is 40.
 * assumption, tune by eye, not sourced.
 */
export const MOVEMENT_KMH = {
  footCattle: 3.5,
  footHerder: 5,
  worker: 5,
  horse: 12,
  bakkie: 40,
} as const;

export type GameConfig = {
  worldSeed: number;
  farm: {
    name: string;
    hectares: number;
    homesteadHectares: number;
    hectaresPerLsu: number;
    landValueNadPerHa: number;
    extraWater?: { boreholes: number; windmills: number; solar: number };
    fenceCondition?: "good" | "fair" | "poor";
  };
  pasture: {
    lsuLiveweightKg: number;
    dailyIntakeFractionOfLiveweight: number;
    consumableFractionOfStandingDm: number;
    residualDmKgPerHaMin: number;
    residualFractionOfPeak: number;
    activeGrazingFractionOfCamp: number;
    maxGrazingDaysRainySeason: number;
    maxGrazingDaysDrySeason: number;
    moveWarnGrazeableFraction: number;
    peakDmKgPerHa: number;
    forageDmKgPerHaMin: number;
    forageDmKgPerHaMax: number;
    bushyPeakFraction: number;
    fullRestDays: number;
    restGrowthFloor: number;
    /** A. TODO gameplay tuning. Extra DM kg/ha/day from trampling at guide stocking (1 LSU per hectaresPerLsu). */
    tramplingDmKgPerHaPerDayAtNominalStocking: number;
    maxDailyGrowthKgPerHa: number;
    startingCoverMin: number;
    startingCoverMax: number;
    initialRestDaysMax: number;
    /** A. TODO tune. Opening camp is topped up to about this many days of grass when the camp can hold it. */
    openingMinGrassDays: number;
    /** S: Kruger method, livestock lesson 1.4. Days from a May forage count through to about February. */
    forageBudgetHorizonDays: number;
  };
  herd: {
    name: string;
    headCount: number;
    averageLiveweightKg: number;
    startingCondition: number;
    startingDaysInCamp: number;
    conditionMin: number;
    conditionMax: number;
    conditionDropPerDayAtNoFeed: number;
    conditionGainPerDayWhenFed: number;
  };
  economy: {
    startingCashNad: number;
    farmhandMonthlyCashNad: number;
    payrollIntervalDays: number;
    defaultWeanerLiveKg: number;
    /** Reuben farm anchor: 13,000 ha, 500 head, N$90k/month running costs (Nov 2026). */
    operatingCostAnchorHectares: number;
    operatingCostAnchorHead: number;
    operatingCostAnchorMonthlyNad: number;
    /**
     * A. TODO: not a published NAU formula. Sub-linear fit so a smaller starter ranch
     * is not charged as if it were 13,000 ha and 500 head.
     */
    operatingCostHaExponent: number;
    /**
     * assumption, tune by eye, not sourced.
     * How strongly the monthly bill follows head count. The Reuben anchor
     * (500 head) is unchanged. A lower number charges a small herd more.
     */
    operatingCostHeadExponent: number;
    /**
     * assumption, tune by eye, not sourced.
     * Share of the cow herd sold as culls once each sale season.
     * Not a published Namibian cull rate.
     */
    offtakeCullShareOfCows: number;
    /**
     * assumption, tune by eye, not sourced.
     * Heifers kept as replacements, as a share of the cows.
     * Heifers above this are surplus weaners.
     */
    offtakeHeiferKeepShareOfCows: number;
    operatingCostShareLabour: number;
    operatingCostShareLick: number;
    operatingCostShareDiesel: number;
    operatingCostShareRepairs: number;
    operatingCostShareOther: number;
    /** A. TODO tune. Game over when cash is at or below this. */
    bankruptFloorNad: number;
    dieselNadPerLitre: number;
    /** S: Reuben, about 600 L of bakkie diesel a month on about 13,000 ha. */
    reubenBakkieLitresPerMonth: number;
    stateVetAdminNadPerMonth: number;
    vaccineNadPerHeadPerYear: number;
    lickNadPerHeadPerMonth: number;
    llpbnLevyRate: number;
    auctionCommissionRate: number;
    ncaGradingNadPerHead: number;
    liveExportLevyRate: number;
    feedlotPriceFactor: number;
    droughtQuickSaleNadPerKg: number;
  };
  cattle: {
    tollyWeightMinKg: number;
    tollyWeightMaxKg: number;
    stoorWeightMinKg: number;
    stoorWeightMaxKg: number;
    oxWeightMinKg: number;
    /**
     * S: NAU live marketing prices finished oxen in the 401 to 600 kg class.
     * The game does not grow an ox past that class.
     */
    oxWeightMaxKg: number;
    /** S: Jannes and Reuben, farm data, 12 Nov 2026. Open heifer slaughter. */
    /**
     * Prices below are market-driven stand-ins. In the real app farmers enter
     * their own prices per kg or per head.
     */
    heiferOpenNadPerKgLive: number;
    /** S: Jannes and Reuben, farm data, 12 Nov 2026. Pregnant heifer slaughter. */
    heiferPregnantNadPerKgLive: number;
    /** S: Jannes tollies band. TODO confirm with Reuben: wet Dec to Apr mapped to high end N$38. */
    tollyNadPerKgWetSeason: number;
  /** S: Jannes tollies band. TODO confirm with Reuben: dry months mapped to low end N$32. */
    tollyNadPerKgDrySeason: number;
    /** Months that use tollyNadPerKgWetSeason (Dec to Apr). */
    tollyWetPriceMonths: number[];
    /** TODO confirm with Reuben. Midpoint between tolly and ox live prices. */
    stoorNadPerKgLive: number;
    /** S: Jannes and Reuben, farm data, 12 Nov 2026. Finished oxen. */
    oxNadPerKgLive: number;
    /** A. kg/day liveweight gain for heifers and steers under 250 kg when intake is adequate. */
    dailyYoungstockGainKg: number;
    /** S: Reuben, 12 Nov 2026. Healthy cattle of 250 kg and over gain about 600 g/day in good conditions. */
    gainKgPerDayFrom250: number;
    /** Liveweight where Reuben's 600 g/day figure starts. */
    gainFromKg: number;
    /** A. Month before calving when open heifers are marked pregnant. */
    heiferBreedingMonth: number;
    /**
     * assumption, tune by eye, not sourced.
     * Share of open heifers marked pregnant each August.
     * Not the NAU cow calving benchmark.
     */
    heiferPregnancyFraction: number;
    /** A. Fraction of pregnant heifers that calve and join as cows. */
    heiferCalvingFraction: number;
  };
  calendar: {
    seasonStartMonth: number;
    rainyMonths: number[];
    calvingMonths: number[];
    weaningMonths: number[];
    weanerSaleMonths: number[];
    startYear: number;
    startMonth: number;
    startDay: number;
    startHour: number;
    /** Game days in one calendar month at default speed. FS style setting. */
    daysPerMonthDefault: number;
    daysPerMonthMin: number;
    daysPerMonthMax: number;
    daysPerMonthRealism: number;
    /** A. TODO: ecology was tuned for about this many steps per month. */
    ecologyReferenceDaysPerMonth: number;
  };
  story: {
    poorFeedIntakeRatio: number;
    poorFeedGrazeable: number;
    warnPoorFeedDays1: number;
    warnPoorFeedDays2: number;
    warnPoorFeedDays3: number;
    weightLossStartsDay: number;
    dailyWeightLossKg: number;
    minAverageLiveweightKg: number;
    breedingMinCondition: number;
    breedingResumeCondition: number;
    deathStartsDay: number;
    deathMaxCondition: number;
    dailyDeathRateAtZeroCondition: number;
    /**
     * S: Meat Board livestock sector strategy, about 2012. Weaning south of the
     * veterinary cordon near 65%, if that rate could be reached. Dated national
     * planning, not a fresh census.
     * The NAU 90% calving figure is a benchmark good farms aim for. Condition,
     * lick, and bull ratio do not raise this crop, so the default is 65% weaned.
     * Split across September and October.
     */
    monthlyCalvingFraction: number;
    /**
     * The Meat Board figure is already calves weaned. This stays at 1 so the
     * 65% crop is not cut a second time. No separate survival rate is sourced.
     */
    weaningFraction: number;
    bullFraction: number;
    oxFraction: number;
    weanerFraction: number;
    calfFraction: number;
    droughtWatchStartMonth: number;
    droughtDeficitWarnMm: number;
    droughtWatchThreshold: number;
    droughtForageCutMax: number;
    droughtWarnMonth: number;
    droughtChoiceScore: number;
    droughtChoiceMonth: number;
    droughtSellTollies: number;
    droughtSupplementDays: number;
    /** Boskos drought feed, kg per head per day (Reuben: cattle 150 to 250 g/day). */
    droughtBoskosKgPerHeadDay: number;
    /** Reuben lick N$5,000 to 7,000/t as proxy until boskos cash price is sourced (TODO). */
    droughtBoskosNadPerKg: number;
    droughtCamelthornPodsKgPerHeadDay: number;
    supplementConditionPerDay: number;
    farmhandWaterCheckInterval: number;
    farmhandWaterConditionBonus: number;
    farmhandMoveCondition: number;
  };
  rain: {
    monthlyMeanMm: number[];
    /**
     * S: the only Otjozondjupa season totals in the repo.
     * The monthly table sums to their mean. Each played year is one of these three,
     * so the 287 mm dry season (the census run includes 2012/13) happens one year in three.
     * A total outside this span is not supported by these three seasons.
     */
    censusSeasonMm: number[];
    monthlyRainDayChance: number[];
    maxDailyRainMm: number;
    moistureMmForFullGrowth: number;
    moistureRetention: number;
    /**
     * assumption, tune by eye, not sourced.
     * A fall at or above this starts the six week rest clock and counts as the last useful rain.
     * Smaller falls still go in the rain book.
     */
    usefulRainMm: number;
    /**
     * assumption, tune by eye, not sourced.
     * Ground reads wet while soil moisture is at or above this.
     * Overnight retention is 0.88, so a solid storm stays visibly wet for about a day or two.
     */
    wetGroundMoistureMm: number;
    /**
     * assumption, tune by eye, not sourced.
     * How many rain book lines a save keeps. Older lines drop off.
     */
    rainLogCap: number;
    /**
     * assumption, tune by eye, not sourced.
     * Share of a full growth day's moisture before the lick nudge can call the veld green.
     * Cover still has to reach grassColourMidpoint. This is not a new climate threshold.
     */
    greenVeldMoistureFraction: number;
  };
  transit: {
    kmPerTile: number;
    maxSpanKm: number;
    playMsMin: number;
    playMsMax: number;
    fastMsMin: number;
    fastMsMax: number;
    minDistanceKm: number;
    walkSpeedKmH: number;
    /** Cattle walk. Assumption: 3.5 km/h, inside the 3 to 4 km/h range. */
    cattleWalkKmH: number;
    /** Farmer or herder walking to the herd, and walking home. */
    herderWalkKmH: number;
    /** Daylight clock rate while a drive is on. 0.5 is a tuning value. */
    driveClockFactor: number;
    /**
     * Grazing wander in real kilometres per real hour.
     * assumption, tune by eye, not sourced.
     * Not scaled by the ranch clock or by 1x, 2x, or 3x. Pause stops it.
     */
    grazeWalkKmH: number;
    fastPlayFraction: number;
  };
  map: {
    tilesX: number;
    tilesY: number;
    borderTiles: number;
    campCountMin: number;
    campCountMax: number;
    centerInset: number;
    campCenterMinDistance: number;
    minCampTiles: number;
    placementAttempts: number;
    homesteadTilesX: number;
    homesteadTilesY: number;
    treeChance: number;
    bushChanceOpen: number;
    bushChanceBushy: number;
    outsidePlantFactor: number;
    treeScaleMin: number;
    treeScaleMax: number;
    bushScaleMin: number;
    bushScaleMax: number;
    yard: {
      house: { x: number; y: number };
      windmill: { x: number; y: number };
      reservoir: { x: number; y: number };
      kraal: { x: number; y: number };
      shed: { x: number; y: number };
    };
    /** Place the opening herd in the grazing camp beside the homestead yard. */
    herdStartNearYard?: boolean;
  };
  time: {
    dayLengthSecondsDefault: number;
    dayLengthOptions: number[];
    daylightSeconds: number;
    nightSeconds: number;
    catchUpCapMs: number;
    fixedSimTickMs: number;
    /** assumption, tune by eye, not sourced. Real milliseconds between saves while only the minute is changing. */
    clockSaveMinGapMs: number;
  };
  view: {
    tileWidth: number;
    tileHeight: number;
    boundsPadPx: number;
    fitMargin: number;
    secondsPerDayPlay: number;
    secondsPerDayFast: number;
    maxFrameMs: number;
    maxDaysPerFrame: number;
    phoneTilePx: number;
    desktopTilePx: number;
    desktopMinWidthPx: number;
    maxTilePx: number;
    wheelZoomStep: number;
    dragSlopPx: number;
    herdPickTiles: number;
    herdPickMinScreenPx: number;
    grassColourMidpoint: number;
    soilMixAtBare: number;
    tileShadeSpread: number;
    cowBobPx: number;
    fencePostSpacingPx: number;
    terrainChunkTiles: number;
    propCullPadPx: number;
    moveMs: number;
    windmillRadiansPerSecond: number;
    fencePx: number;
    fenceBoundaryPx: number;
    fenceSelectedPx: number;
    ringRx: number;
    ringRy: number;
    ringLinePx: number;
    labelSizePx: number;
    rainDropCap: number;
    /** assumption, tune by eye, not sourced. Screen streaks drawn in a storm cell. */
    stormStreakCap: number;
    /** assumption, tune by eye, not sourced. Camp colour wash at close zoom, 0 to 1. */
    campWashAlphaNear: number;
    /**
     * assumption, tune by eye, not sourced. Camp colour wash on the whole farm map, 0 to 1.
     * A tint over the sand. It must not paint the ground out.
     */
    campWashAlphaFar: number;
    /** assumption, tune by eye, not sourced. How far high cover moves from gold toward the flush green. */
    flushCoverMix: number;
    /** assumption, tune by eye, not sourced. Extra pull toward flush green while the soil is moist. */
    flushMoistureMix: number;
    /** assumption, tune by eye, not sourced. Inner camp fences stay at least this many pixels on screen. */
    minFenceScreenPx: number;
    /** assumption, tune by eye, not sourced. Outer boundary, a little heavier than the inner wires. */
    minBoundaryScreenPx: number;
    /** assumption, tune by eye, not sourced. Gate bar thickness on screen. */
    minGateScreenPx: number;
    /** assumption, tune by eye, not sourced. Gate bar length on screen, so the opening still reads. */
    gateTickScreenPx: number;
    /** assumption, tune by eye, not sourced. Gap left around a gate, in screen pixels. */
    gateGapScreenPx: number;
    /** assumption, tune by eye, not sourced. Below this on-screen cow length, draw a herd marker instead of specks. */
    herdMarkerBelowCowPx: number;
    /** assumption, tune by eye, not sourced. Camp names stay up until the cows are large enough to read the ground. */
    campLabelMaxZoom: number;
    /** assumption, tune by eye, not sourced. A camp name stays this many pixels inside the screen when its home is off-camera. */
    campLabelPinScreenPx: number;
    /** assumption, tune by eye, not sourced. A tree speck never shrinks below this, even on a phone-wide map. */
    minTreeScreenPx: number;
    /** assumption, tune by eye, not sourced. A bush speck never shrinks below this. */
    minBushScreenPx: number;
    /** assumption, tune by eye, not sourced. House, sheds, and worker houses stay this tall as one cluster. */
    minHomesteadClusterScreenPx: number;
    /** assumption, tune by eye, not sourced. The cattle stay a visible cluster at least this wide. */
    minHerdClusterScreenPx: number;
    /** assumption, tune by eye, not sourced. Each windmill, solar pump, and trough stays at least this tall. */
    minWaterKitScreenPx: number;
    /** assumption, tune by eye, not sourced. A person or vehicle out on a job stays at least this tall. */
    minActorScreenPx: number;
    /** assumption, tune by eye, not sourced. Below this zoom the two sandy ruts are thinner than a pixel, so the road is one thickened line. */
    twoTrackMinZoom: number;
    /** assumption, tune by eye, not sourced. That thickened road stays at least this many pixels on screen. */
    minRoadScreenPx: number;
    /** assumption, tune by eye, not sourced. A painted gate sprite is used once the opening is at least this many pixels wide. */
    gateSpriteMinScreenPx: number;
    /**
     * assumption, tune by eye, not sourced. Furthest camera zoom the render sweep has checked.
     * Pinch-out never goes further than this, and never further than the whole farm with a small margin.
     * A smaller number would be further out than that check.
     */
    verifiedRenderMinZoom: number;
    /** assumption, tune by eye, not sourced. One wet-sand disc around the house, in metres. */
    wetYardRadiusM: number;
    /** assumption, tune by eye, not sourced. Strength of that disc. Low enough that the yard stays readable. */
    wetYardAlpha: number;
    /** assumption, tune by eye, not sourced. World sprites stay at least this many pixels tall. */
    minPropScreenPx: number;
    /** assumption, tune by eye, not sourced. Worker cottages stay at least this tall on screen. */
    minWorkerHouseScreenPx: number;
    /** assumption, tune by eye, not sourced. Longest edge of the baked veld texture. */
    vegBakeMaxPx: number;
  };
  /**
   * Season aims, warnings, and the jobs that wait for the player.
   * Every number here is assumption, tune by eye, not sourced.
   */
  play: {
    /** assumption, tune by eye, not sourced. Game days between water rounds. */
    waterRoundIntervalDays: number;
    /**
     * assumption, tune by eye, not sourced.
     * Condition lost when a due water round is skipped in a rainy month.
     * Smaller than the dry penalty: rain is already in the troughs.
     */
    missedWaterRoundCondition: number;
    /**
     * assumption, tune by eye, not sourced.
     * Condition lost when a due water round is skipped in the dry.
     * A year of skips should pull condition through the breeding line.
     * One skip must not empty the herd.
     */
    missedWaterRoundConditionDry: number;
    /**
     * assumption, tune by eye, not sourced.
     * Map units from the trough where the check starts, so the farmer and the trough fit in one view.
     */
    waterApproachTiles: number;
    /** assumption, tune by eye, not sourced. Farmer height on screen while a water round is on camera. */
    waterFarmerMinPx: number;
    /** assumption, tune by eye, not sourced. How long the trough walk takes on screen, in real milliseconds. */
    waterRoundWalkMs: number;
    /** assumption, tune by eye, not sourced. Trough sits this many metres off the fence, into the camp. */
    waterStandOffM: number;
    /** assumption, tune by eye, not sourced. Pump sits this many metres beside the trough. */
    waterPumpSpacingM: number;
    /** assumption, tune by eye, not sourced. Trough width on screen during a water round. */
    waterTroughMinScreenPx: number;
    /** assumption, tune by eye, not sourced. Warn when cash covers this many months or fewer at the current bill. */
    cashWarnMonths: number;
    /** assumption, tune by eye, not sourced. Warn again when cash covers this many months or fewer. */
    cashWarnUrgentMonths: number;
    /**
     * assumption, tune by eye, not sourced.
     * Warn when this camp has this many days of grass or fewer.
     * Opening camps sit above this. The move line already turns on under 2 days.
     */
    grassWarnDays: number;
    /** assumption, tune by eye, not sourced. Warn when condition is at or below this, still above a lost herd. */
    conditionWarn: number;
  };
  /**
   * Workers, horses, and gear that breaks.
   * Sourced wages stay as written. Anything without a source is tagged in the value.
   */
  crewUpkeep: {
    /** S: agricultural minimum cash wage from 1 Jan 2026, N$14/hour times 195 hours. */
    workerCashWageNadPerMonth: number;
    /** S: 2023 farm ration allowance, still required on top of the cash wage. */
    workerRationNadPerMonth: number;
    /** assumption, tune by eye, not sourced. Jobs one farmhand can finish in a day. */
    jobsPerWorkerPerDay: number;
    /** assumption, tune by eye, not sourced. Jobs the farmer can finish alone in a day. */
    playerJobsPerDay: number;
    /** assumption, tune by eye, not sourced. Most hands on this farm. */
    maxWorkers: number;
    /** assumption, tune by eye, not sourced. A few horses, one per rider. */
    maxHorses: number;
    /** assumption, tune by eye, not sourced. What a working stock horse costs to buy. Ask Reuben. */
    horsePurchaseNad: number;
    /** assumption, tune by eye, not sourced. Feed for one horse for a month. Ask Reuben. */
    horseFeedNadPerMonth: number;
    /** assumption, tune by eye, not sourced. One farrier visit. Ask Reuben. */
    farrierNadPerVisit: number;
    /** S: a farrier about every six weeks. Rounded to every second game month. */
    farrierEveryMonths: number;
    /** assumption, tune by eye, not sourced. Chance a sound horse goes lame this month. */
    horseLameChancePerMonth: number;
    /** assumption, tune by eye, not sourced. Months a lame horse stays off work. */
    horseLameMonths: number;
    /** assumption, tune by eye, not sourced. Vet call when a horse goes lame. Ask Reuben. */
    horseVetNad: number;
    /** S: annual upkeep of a wind driven pump, expert interviews in the commons study. */
    windmillServiceNadPerYear: number;
    /** S: annual upkeep of a diesel driven pump, same study. */
    dieselPumpServiceNadPerYear: number;
    /** assumption, tune by eye, not sourced. Solar service until Reuben gives a figure. Same as a windmill. */
    solarServiceNadPerYear: number;
    /** assumption, tune by eye, not sourced. Ordinary windmill repair. Ask Reuben. */
    windmillRepairNad: number;
    /** assumption, tune by eye, not sourced. Ordinary solar pump repair. Ask Reuben. */
    solarRepairNad: number;
    /** assumption, tune by eye, not sourced. A trough that leaks. Ask Reuben. */
    troughRepairNad: number;
    /** assumption, tune by eye, not sourced. A reservoir that leaks. Ask Reuben. */
    reservoirRepairNad: number;
    /** assumption, tune by eye, not sourced. One broken fence section. Ask Reuben. */
    fenceRepairNad: number;
    /** assumption, tune by eye, not sourced. Bakkie that will not start. Ask Reuben. */
    bakkieRepairNad: number;
    /** assumption, tune by eye, not sourced. Chance each piece of gear breaks in a month if nobody checks it. */
    breakChancePerMonth: number;
    /** assumption, tune by eye, not sourced. Preventive checks multiply the break chance by this. */
    preventionFactor: number;
    /** assumption, tune by eye, not sourced. Condition lost each day a trough is dry because the pump is down. */
    dryTroughConditionPerDay: number;
    /** assumption, tune by eye, not sourced. Condition lost when the herd is walked on foot. */
    footDriveConditionLoss: number;
    /** assumption, tune by eye, not sourced. Condition lost when the same move is ridden. */
    mountedDriveConditionLoss: number;
    /** assumption, tune by eye, not sourced. Herd speed while a sound horse pushes them. The horse itself is 12 km/h. */
    mountedHerdKmH: number;
  };
  score: {
    /** assumption, tune by eye, not sourced. Year score starts here and only falls. */
    start: number;
    /** assumption, tune by eye, not sourced. Each season aim the player missed. */
    missedGoalPenalty: number;
    /** assumption, tune by eye, not sourced. Each milestone still unpaid at the year card. */
    unpaidMilestonePenalty: number;
    /** assumption, tune by eye, not sourced. Points lost per condition point below the opening condition. */
    conditionDropWeight: number;
    /**
     * assumption, tune by eye, not sourced.
     * Cap on the thin-herd penalty. High enough that condition under 10 scores under 40
     * even when every aim is met.
     */
    conditionDropCap: number;
    /**
     * assumption, tune by eye, not sourced.
     * Points lost when cash and the herd's auction value together wipe out the starting cash.
     * A smaller drop scales down. The auction prices are the ones already used for a sale.
     * Tuned so a year that keeps condition and grows the herd can still rate Thriving,
     * and a year that stays on bare grass rates Struggling.
     */
    cashLossWeight: number;
    /**
     * assumption, tune by eye, not sourced.
     * Points lost for selling breeding cows or pregnant heifers beyond the year's cull.
     * Selling that whole breeding herd costs this many points. A cull inside the offtake costs none.
     * Cash from those sales does not buy the points back.
     */
    breedingSaleWeight: number;
  };
};

export const CONFIG: GameConfig = {
  // A. The same seed builds the same farm, so a refresh is the same place.
  worldSeed: 3300,

  farm: {
    name: "Otjozondjupa",
    // S: Otjozondjupa census average is 3,327 ha. The playable ranch is 3,300 ha.
    // The outline is about 5.7 km by 5.7 km, in the same metres as the cow.
    hectares: 3_300,
    // A. The yard, windmill and kraal are not grazing land.
    homesteadHectares: 8,
    // S: savanna farms are often quoted at 8 to 10 ha per LSU. A: this prototype uses 10, the lighter end of that quote.
    hectaresPerLsu: 10,
    // S: Otjozondjupa agricultural land, N$1,951 per ha in the 2023 NSA land price index. Not spendable in this prototype.
    landValueNadPerHa: 1951,
  },

  pasture: {
    // S: NAU rangeland manual. One LSU is an ox of 450 kg.
    lsuLiveweightKg: 450,
    // S: Kruger forage budget. Daily demand is 3% of liveweight.
    dailyIntakeFractionOfLiveweight: 0.03,
    // S: Kruger counts half of standing dry matter as consumable in the May forage budget. The rest stays as litter.
    consumableFractionOfStandingDm: 0.5,
    // S: photo guide low end. Ungrazable litter is at least this much dry matter per ha.
    residualDmKgPerHaMin: 30,
    // A: typical litter left after a graze, as a fraction of that camp's own peak. Tuned for this map, not a measured litter curve.
    residualFractionOfPeak: 0.125,
    // A: share of camp hectares actively defoliated before you move the herd. NAU warns that use concentrates near water.
    activeGrazingFractionOfCamp: 0.22,
    // S: NAU growing season rule, one to two weeks grazing. This build uses fourteen days.
    maxGrazingDaysRainySeason: 14,
    // S: NAU dormant season rule, two weeks to one month. This build uses twenty eight days.
    maxGrazingDaysDrySeason: 28,
    // A: warn when grazable grass in the camp falls below this fraction of the peak band.
    moveWarnGrazeableFraction: 0.35,
    // S: the Namibian photo guide shows thornbush savanna from about 30 to 2,200 kg DM/ha.
    // A: 1,600 is an open-camp peak inside that range, for a fair year.
    peakDmKgPerHa: 1600,
    // S: photo guide low end. Peaks are clamped to this.
    forageDmKgPerHaMin: 30,
    // S: photo guide high end. Peaks are clamped to this.
    forageDmKgPerHaMax: 2200,
    // S: bush encroachment can cut capacity by about 40% in wetter savanna.
    // A: a bushy camp on this farm keeps 60% of the open peak. Camps vary between the two.
    bushyPeakFraction: 0.6,
    // S: NAU. About six weeks of rest in the growing season.
    fullRestDays: 42,
    // S: Kruger method, livestock lesson 1.4. Plan from May through to about February.
    forageBudgetHorizonDays: 270,
    // A. A camp that cattle have just left still grows. It reaches full speed after fullRestDays.
    restGrowthFloor: 0.7,
    // S: Reuben (Namibian farmer). Grass only recovers while a camp rests empty. Cattle in camp plough the veld.
    // A. TODO gameplay tuning. Trampling scales with LSU/ha above this rate at guide stocking (hectaresPerLsu).
    tramplingDmKgPerHaPerDayAtNominalStocking: 0.65,
    // A. Tuned so a rested camp can refill across a rainy season.
    maxDailyGrowthKgPerHa: 14,
    // A. Starting cover as a fraction of each camp's own peak, so the map opens with green and gold camps.
    startingCoverMin: 0.58,
    startingCoverMax: 0.96,
    // A. Camps the herd is not in have already had some rest when the game opens.
    initialRestDaysMax: 50,
    // A. TODO tune. Enough opening grass that the first days are a choice, not a crisis.
    openingMinGrassDays: 18,
  },

  herd: {
    name: "Cattle herd",
    // A. 120 head is under the farm carrying capacity (3,300 ha / 10 ha per LSU = 330 LSU).
    headCount: 120,
    // S: the 450 kg LSU weight. A: every head in this prototype is treated as one LSU.
    averageLiveweightKg: 450,
    // A. A 0 to 100 game score, not a formal body condition score.
    startingCondition: 76,
    // A. They have already spent a few days in the opening camp.
    startingDaysInCamp: 4,
    conditionMin: 0,
    conditionMax: 100,
    // A. Points lost per day when the herd gets none of its daily demand. Shortfalls scale this down.
    conditionDropPerDayAtNoFeed: 2.2,
    // A. Points gained per day when the herd eats its full demand.
    conditionGainPerDayWhenFed: 0.55,
  },

  economy: {
    // A. Operating cash on hand at game start.
    startingCashNad: 250000,
    // S: NAU Ox Production 2025 permanent salary N$2,168.62/worker/month (Reuben may pay more; not modeled).
    farmhandMonthlyCashNad: 2168.62,
    payrollIntervalDays: 30,
    defaultWeanerLiveKg: 220,
    operatingCostAnchorHectares: 13000,
    operatingCostAnchorHead: 500,
    operatingCostAnchorMonthlyNad: 90000,
    // assumption, tune by eye, not sourced. The 500 head, 13,000 ha anchor is unchanged.
    // Left at 0.52 and 0.62. A lower pair made the year's weaner cheque miss the bill.
    operatingCostHaExponent: 0.52,
    // assumption, tune by eye, not sourced. A trial at 0.80 only made a small herd cheaper.
    operatingCostHeadExponent: 0.62,
    // assumption, tune by eye, not sourced. See GameConfig.economy.offtakeCullShareOfCows.
    offtakeCullShareOfCows: 0.12,
    // assumption, tune by eye, not sourced. See GameConfig.economy.offtakeHeiferKeepShareOfCows.
    offtakeHeiferKeepShareOfCows: 0.37,
    // S-ish: Ox Production 2025 cost mix (labour, feeds, fuel, repairs, other).
    operatingCostShareLabour: 0.16,
    operatingCostShareLick: 0.2,
    operatingCostShareDiesel: 0.18,
    operatingCostShareRepairs: 0.1,
    operatingCostShareOther: 0.36,
    // A. TODO tune. Cash at or under this ends the run.
    bankruptFloorNad: -20000,
    // S: Reuben Nov 2026 ~N$30/L diesel (NAU sheet: N$21.36/L).
    dieselNadPerLitre: 30,
    // S: Reuben, about 600 L a month on about 13,000 ha. See GameConfig.economy.reubenBakkieLitresPerMonth.
    reubenBakkieLitresPerMonth: 600,
    // S-ish: Reuben state vets, admin only; NAU cites N$9,815/yr private visit on 488 head.
    // Already inside the 36% other share of the running-cost anchor. Not a second charge.
    stateVetAdminNadPerMonth: 150,
    // S: NAU Medicine & Veterinary N$75,876/yr ÷ 488 head.
    // Already inside the 36% other share. Not added again per head.
    vaccineNadPerHeadPerYear: 155.5,
    // S: NAU feeds N$183,036/yr ÷ 488 head ÷ 12.
    lickNadPerHeadPerMonth: 31.25,
    // S: NAU Meat Board levy 0.7% (LLPBN schedule also cites 0.6%; game uses NAU).
    llpbnLevyRate: 0.007,
    // S: NAU Marketing Commission 6%.
    auctionCommissionRate: 0.06,
    // S: NAU NCA grading & inspection N$16.85/head.
    ncaGradingNadPerHead: 16.85,
    liveExportLevyRate: 0.01,
    feedlotPriceFactor: 1.03,
    // S-ish: NAU lean cows live N$27.90/kg distressed band.
    droughtQuickSaleNadPerKg: 27.9,
  },

  cattle: {
    tollyWeightMinKg: 180,
    tollyWeightMaxKg: 299,
    stoorWeightMinKg: 300,
    stoorWeightMaxKg: 399,
    oxWeightMinKg: 400,
    // S: NAU live marketing class 401 to 600 kg. See GameConfig.cattle.oxWeightMaxKg.
    oxWeightMaxKg: 600,
    heiferOpenNadPerKgLive: 28,
    heiferPregnantNadPerKgLive: 34,
    tollyNadPerKgWetSeason: 38,
    tollyNadPerKgDrySeason: 32,
    tollyWetPriceMonths: [12, 1, 2, 3, 4],
    stoorNadPerKgLive: 37,
    oxNadPerKgLive: 40,
    dailyYoungstockGainKg: 0.45,
    gainKgPerDayFrom250: 0.6,
    gainFromKg: 250,
    heiferBreedingMonth: 8,
    // assumption, tune by eye, not sourced. Was 0.35. See GameConfig.cattle.heiferPregnancyFraction.
    heiferPregnancyFraction: 0.6,
    heiferCalvingFraction: 0.9,
  },

  calendar: {
    // S: the Atlas of Namibia rainfall season runs 1 July to 30 June. Lesson 8.2 uses the same year.
    seasonStartMonth: 7,
    // A for the label. These are the months that hold most of the rain in the table below, November to April.
    rainyMonths: [11, 12, 1, 2, 3, 4],
    // S: calving ~Oct after Jan/Feb mating in south (namibian-livestock §2.2, seasonal calendar Sep to Oct).
    calvingMonths: [9, 10],
    // S: wean early calves in May (namibian-livestock §4.5).
    weaningMonths: [5],
    // S: weaner sales Apr to Jun (namibian-livestock §4.5; Agra weaner championship H2).
    weanerSaleMonths: [4, 5, 6],
    // A. Opening morning, early in the dry season, so grass holds or falls until the rains.
    startYear: 2026,
    startMonth: 8,
    startDay: 1,
    startHour: 6,
    daysPerMonthDefault: 3,
    daysPerMonthMin: 1,
    daysPerMonthMax: 7,
    daysPerMonthRealism: 28,
    ecologyReferenceDaysPerMonth: 30,
  },

  time: {
    dayLengthSecondsDefault: 240,
    dayLengthOptions: [180, 240, 300],
    daylightSeconds: 160,
    nightSeconds: 80,
    catchUpCapMs: 8000,
    fixedSimTickMs: 50,
    // assumption, tune by eye, not sourced. See GameConfig.time.clockSaveMinGapMs.
    clockSaveMinGapMs: 400,
  },

  story: {
    // A: intake below this counts as starvation stress.
    poorFeedIntakeRatio: 0.18,
    poorFeedGrazeable: 0.08,
    // A: warned and recoverable ladder (fun-and-retention §4.2 telegraph negatives).
    warnPoorFeedDays1: 5,
    warnPoorFeedDays2: 12,
    warnPoorFeedDays3: 21,
    weightLossStartsDay: 8,
    // A: kg liveweight lost per poor-feed day once weight loss starts.
    dailyWeightLossKg: 1.2,
    minAverageLiveweightKg: 320,
    breedingMinCondition: 45,
    breedingResumeCondition: 55,
    deathStartsDay: 28,
    deathMaxCondition: 12,
    // A: share of herd lost per day at critical condition on bare veld.
    dailyDeathRateAtZeroCondition: 0.012,
    // S: Meat Board about 2012, 65% weaned, half in each of September and October.
    // The NAU 90% benchmark is not applied. See the type comment.
    monthlyCalvingFraction: 0.325,
    weaningFraction: 1,
    bullFraction: 0.03,
    oxFraction: 0.05,
    weanerFraction: 0.08,
    calfFraction: 0.12,
    droughtWatchStartMonth: 11,
    // A: mm below expected when drought watch begins.
    droughtDeficitWarnMm: 25,
    droughtWatchThreshold: 0.2,
    // A: max cut to regrowth when drought score is 1.
    droughtForageCutMax: 0.55,
    droughtWarnMonth: 1,
    droughtChoiceScore: 0.45,
    droughtChoiceMonth: 2,
    /** Young steers sold in drought quick down (was weaners). */
    droughtSellTollies: 8,
    droughtSupplementDays: 30,
    droughtBoskosKgPerHeadDay: 0.2,
    droughtBoskosNadPerKg: 5.5,
    droughtCamelthornPodsKgPerHeadDay: 0.03,
    supplementConditionPerDay: 0.25,
    farmhandWaterCheckInterval: 3,
    farmhandWaterConditionBonus: 0.08,
    farmhandMoveCondition: 50,
  },

  rain: {
    // Index 0 is unused. Months 1 to 12 follow.
    // A for the monthly shape. The months sum to 446 mm.
    // S for the scale: Otjozondjupa census seasons were 548, 287 and 503 mm, so a few hundred millimetres is the right band.
    // S for the pattern: rain belongs in the summer, and this table puts almost all of it in November to April.
    monthlyMeanMm: [0, 95, 90, 70, 30, 5, 0, 0, 1, 5, 15, 55, 80],
    // S: Otjozondjupa census seasons 548, 287 and 503 mm. Do not add figures that are not in the repo.
    censusSeasonMm: [548, 287, 503],
    // A. Old storm-day chances. Played rain no longer skips days from this table.
    // A skip plus an exponential tail put years outside the three census seasons above.
    monthlyRainDayChance: [0, 0.4, 0.38, 0.32, 0.18, 0.08, 0.02, 0, 0.03, 0.08, 0.16, 0.3, 0.36],
    // A. Cap on one storm, so a rare exponential tail cannot dump an unreal day of rain.
    maxDailyRainMm: 80,
    // A. Soil moisture (mm of recent rain, decaying) that gives a full day of regrowth.
    moistureMmForFullGrowth: 24,
    // A. Fraction of soil moisture kept overnight. A storm keeps feeding growth for days, then fades.
    moistureRetention: 0.88,
    // assumption, tune by eye, not sourced. See GameConfig.rain.usefulRainMm.
    usefulRainMm: 5,
    // assumption, tune by eye, not sourced. See GameConfig.rain.wetGroundMoistureMm.
    wetGroundMoistureMm: 12,
    // assumption, tune by eye, not sourced. See GameConfig.rain.rainLogCap.
    rainLogCap: 96,
    // assumption, tune by eye, not sourced. See GameConfig.rain.greenVeldMoistureFraction.
    greenVeldMoistureFraction: 0.35,
  },

  transit: {
    // One coordinate unit is one metre, the same metre as the cow. 0.001 km per unit.
    kmPerTile: 0.001,
    maxSpanKm: 5.7,
    playMsMin: 6000,
    playMsMax: 15000,
    fastMsMin: 1500,
    fastMsMax: 4500,
    minDistanceKm: 0.15,
    /**
     * Cattle walking a drive. Assumption: Jannes said cattle walk about 3 to 4 km/h.
     * 3.5 is the middle of that band.
     */
    cattleWalkKmH: MOVEMENT_KMH.footCattle,
    /** Kept for older call sites. Same figure as cattleWalkKmH. */
    walkSpeedKmH: MOVEMENT_KMH.footCattle,
    /** Herder on foot. A hired worker uses the same pace until that number is raised. */
    herderWalkKmH: MOVEMENT_KMH.footHerder,
    /**
     * Tuning value for Jannes. While a drive or the walk out to the herd is on,
     * the ranch clock runs at this fraction of its usual speed. 0.5 makes a
     * daylight hour about 27 real seconds at 1x, so a 1 km neighbour move is
     * about 8 seconds. Pause, x2 and x3 still scale everything together.
     */
    driveClockFactor: 0.5,
    // assumption, tune by eye, not sourced. Real km/h while grazing. See GameConfig.transit.grazeWalkKmH.
    grazeWalkKmH: 0.4,
    /** Realtime fast mode is this fraction of play duration (never below fastMsMin). */
    fastPlayFraction: 0.22,
  },

  map: {
    // A. Eight to ten camps. The metre map picks 8, 9, or 10 from the seed, not this range.
    tilesX: FARM_MAP_TILES,
    tilesY: FARM_MAP_TILES,
    borderTiles: tilesFromPrevious(3),
    campCountMin: 8,
    campCountMax: 10,
    centerInset: tilesFromPrevious(4),
    campCenterMinDistance: tilesFromPrevious(7),
    minCampTiles: Math.round(70 * (FARM_MAP_TILES / PREVIOUS_MAP_TILES) ** 2),
    placementAttempts: 48,
    homesteadTilesX: 7,
    homesteadTilesY: 6,
    // Tuned so seed 3300 still plants about 162 trees (the shipped default farm).
    treeChance: 0.0106,
    bushChanceOpen: 0.12 * VEGETATION_COUNT_SCALE * BUSH_COUNT_TRIM,
    bushChanceBushy: 0.3 * VEGETATION_COUNT_SCALE * BUSH_COUNT_TRIM,
    outsidePlantFactor: 0.4,
    treeScaleMin: 0.85,
    treeScaleMax: 1.15,
    bushScaleMin: 0.8,
    bushScaleMax: 1.2,
    // Fallback offsets. generateFarm places the live yard from the road in waterLayout.ts.
    yard: {
      house: { x: 1, y: 1 },
      windmill: { x: 3, y: 1 },
      reservoir: { x: 4, y: 2 },
      kraal: { x: 1, y: 3 },
      shed: { x: 5, y: 2 },
    },
  },

  view: {
    // A. Classic 2:1 isometric diamond.
    tileWidth: 64,
    tileHeight: 32,
    boundsPadPx: 24,
    fitMargin: 0.92,
    /** Legacy fallbacks; the ranch clock uses config.time day length instead. */
    secondsPerDayPlay: 240,
    secondsPerDayFast: 80,
    maxFrameMs: 200,
    maxDaysPerFrame: 3,
    phoneTilePx: 34,
    desktopTilePx: 48,
    desktopMinWidthPx: 900,
    maxTilePx: 96,
    wheelZoomStep: 1.12,
    dragSlopPx: 10,
    herdPickTiles: 1.8,
    herdPickMinScreenPx: 56,
    grassColourMidpoint: 0.62,
    soilMixAtBare: 0.55,
    tileShadeSpread: 6,
    cowBobPx: 0.8,
    fencePostSpacingPx: 18,
    terrainChunkTiles: 16,
    propCullPadPx: 96,
    moveMs: 480,
    windmillRadiansPerSecond: 0.8,
    fencePx: 3,
    fenceBoundaryPx: 4.5,
    fenceSelectedPx: 5,
    ringRx: 150,
    ringRy: 78,
    ringLinePx: 3,
    labelSizePx: 20,
    rainDropCap: 40,
    // assumption, tune by eye, not sourced. Dense enough that a still frame reads as rain.
    stormStreakCap: 150,
    // assumption, tune by eye, not sourced. Strong enough to read green or brown over the sand texture.
    campWashAlphaNear: 0.62,
    campWashAlphaFar: 0.5,
    // assumption, tune by eye, not sourced. See GameConfig.view.flushCoverMix.
    flushCoverMix: 0.9,
    // assumption, tune by eye, not sourced. See GameConfig.view.flushMoistureMix.
    flushMoistureMix: 0.45,
    // assumption, tune by eye, not sourced. See GameConfig.view.minFenceScreenPx.
    minFenceScreenPx: 2.4,
    // assumption, tune by eye, not sourced. See GameConfig.view.minBoundaryScreenPx.
    minBoundaryScreenPx: 3.2,
    // assumption, tune by eye, not sourced. See GameConfig.view.minGateScreenPx.
    minGateScreenPx: 3.6,
    // assumption, tune by eye, not sourced. See GameConfig.view.gateTickScreenPx.
    gateTickScreenPx: 14,
    // assumption, tune by eye, not sourced. See GameConfig.view.gateGapScreenPx.
    gateGapScreenPx: 9,
    // assumption, tune by eye, not sourced. See GameConfig.view.herdMarkerBelowCowPx.
    herdMarkerBelowCowPx: 8,
    // assumption, tune by eye, not sourced. See GameConfig.view.campLabelMaxZoom.
    campLabelMaxZoom: 0.55,
    // assumption, tune by eye, not sourced. See GameConfig.view.campLabelPinScreenPx.
    campLabelPinScreenPx: 36,
    // assumption, tune by eye, not sourced. See GameConfig.view.minTreeScreenPx.
    minTreeScreenPx: 2.8,
    // assumption, tune by eye, not sourced. See GameConfig.view.minBushScreenPx.
    minBushScreenPx: 2,
    // assumption, tune by eye, not sourced. See GameConfig.view.minHomesteadClusterScreenPx.
    minHomesteadClusterScreenPx: 52,
    // assumption, tune by eye, not sourced. See GameConfig.view.minHerdClusterScreenPx.
    minHerdClusterScreenPx: 44,
    // assumption, tune by eye, not sourced. See GameConfig.view.minWaterKitScreenPx.
    minWaterKitScreenPx: 18,
    // assumption, tune by eye, not sourced. See GameConfig.view.minActorScreenPx.
    minActorScreenPx: 20,
    // assumption, tune by eye, not sourced. See GameConfig.view.twoTrackMinZoom.
    twoTrackMinZoom: 0.18,
    // assumption, tune by eye, not sourced. See GameConfig.view.minRoadScreenPx.
    minRoadScreenPx: 2.2,
    // assumption, tune by eye, not sourced. See GameConfig.view.gateSpriteMinScreenPx.
    gateSpriteMinScreenPx: 16,
    // assumption, tune by eye, not sourced. See GameConfig.view.verifiedRenderMinZoom.
    verifiedRenderMinZoom: 0.003,
    // assumption, tune by eye, not sourced. See GameConfig.view.wetYardRadiusM.
    wetYardRadiusM: 46,
    // assumption, tune by eye, not sourced. See GameConfig.view.wetYardAlpha.
    wetYardAlpha: 0.2,
    // assumption, tune by eye, not sourced. See GameConfig.view.minPropScreenPx.
    minPropScreenPx: 2,
    // assumption, tune by eye, not sourced. See GameConfig.view.minWorkerHouseScreenPx.
    minWorkerHouseScreenPx: 6,
    // assumption, tune by eye, not sourced. See GameConfig.view.vegBakeMaxPx.
    vegBakeMaxPx: 2048,
  },

  play: {
    // assumption, tune by eye, not sourced. See GameConfig.play.
    waterRoundIntervalDays: 7,
    missedWaterRoundCondition: 4,
    missedWaterRoundConditionDry: 12,
    waterApproachTiles: 8,
    waterFarmerMinPx: 48,
    waterRoundWalkMs: 2800,
    waterStandOffM: 18,
    waterPumpSpacingM: 10,
    waterTroughMinScreenPx: 128,
    cashWarnMonths: 4,
    cashWarnUrgentMonths: 2,
    grassWarnDays: 2,
    conditionWarn: 40,
  },

  crewUpkeep: {
    // S: N$14/hour from 1 Jan 2026, 45 hours a week, 195 hours a month. 14 * 195 = 2730.
    workerCashWageNadPerMonth: 2730,
    // S: ration allowance N$650 a month where food is not given free.
    workerRationNadPerMonth: 650,
    // assumption, tune by eye, not sourced.
    jobsPerWorkerPerDay: 2,
    // assumption, tune by eye, not sourced. Alone, the day fills after one job.
    playerJobsPerDay: 1,
    maxWorkers: 6,
    maxHorses: 4,
    // assumption, tune by eye, not sourced. Ask Reuben what he pays for a stock horse.
    horsePurchaseNad: 15000,
    // assumption, tune by eye, not sourced. Ask Reuben what a horse eats in a month.
    horseFeedNadPerMonth: 450,
    // assumption, tune by eye, not sourced. Ask Reuben what the farrier charges.
    farrierNadPerVisit: 350,
    farrierEveryMonths: 2,
    // assumption, tune by eye, not sourced.
    horseLameChancePerMonth: 0.06,
    horseLameMonths: 1,
    // assumption, tune by eye, not sourced. Ask Reuben what a lame horse costs at the vet.
    horseVetNad: 800,
    windmillServiceNadPerYear: 750,
    dieselPumpServiceNadPerYear: 2350,
    // assumption, tune by eye, not sourced.
    solarServiceNadPerYear: 750,
    // assumption, tune by eye, not sourced.
    windmillRepairNad: 4500,
    solarRepairNad: 4500,
    troughRepairNad: 900,
    reservoirRepairNad: 2200,
    fenceRepairNad: 1400,
    bakkieRepairNad: 3800,
    // assumption, tune by eye, not sourced.
    breakChancePerMonth: 0.1,
    preventionFactor: 0.3,
    dryTroughConditionPerDay: 1.6,
    footDriveConditionLoss: 1.1,
    mountedDriveConditionLoss: 0.25,
    mountedHerdKmH: 6,
  },

  score: {
    // assumption, tune by eye, not sourced. See GameConfig.score.
    start: 100,
    missedGoalPenalty: 25,
    unpaidMilestonePenalty: 8,
    conditionDropWeight: 1,
    conditionDropCap: 70,
    cashLossWeight: 25,
    // assumption, tune by eye, not sourced. See GameConfig.score.breedingSaleWeight.
    breedingSaleWeight: 80,
  },
};

/**
 * assumption, not sourced.
 * assumption, tune by eye, not sourced.
 * Bout lengths, rest lengths, preferred spacing, and how tightly the mob holds
 * together. Jannes can change these. Walk speed, slow graze drift, and body
 * length are not here: they already live on CONFIG.transit and COW_LENGTH_METRES.
 * Cattle drink about every other day (sourced). The exact hour count below is
 * still an assumption.
 */
export const HERD_MOTION_TUNING = {
  grazeBoutMinS: 16,
  grazeBoutMaxS: 52,
  standMinS: 5,
  standMaxS: 20,
  walkMinS: 8,
  walkMaxS: 26,
  /** Walk between feeding spots, on the same real-time graze step. Slower than a drive. */
  spotWalkKmH: 1.1,
  drinkSeconds: 14,
  drinkIntervalGameHours: 48,
  troughReachM: 7,
  candidateCount: 5,
  candidateMinM: 7,
  candidateMaxM: 32,
  restRadiusM: 32,
  /** Share of one body length kept between adults. */
  minGapFractionOfBody: 0.86,
  cohesionStartM: 42,
  /** Share of this step's speed spent pulling back toward the mob. */
  cohesionPull: 0.2,
  grassWeight: 1.4,
  waterWeight: 0.45,
  centreWeight: 0.22,
  crowdWeight: 0.35,
  /** Off until a capture looks right. Shade seeking has no source figure. */
  shadeWeight: 0,
  shadeHourStart: 11,
  shadeHourEnd: 15,
  bareWaterM: 30,
  grassCellM: 40,
  /** How fast a grazed cell fades. Presentation only, not the camp budget. */
  grassWearPerHour: 0.035,
  fenceInsetM: 2.4,
  gateLaneHalfM: 1.2,
  openLaneHalfM: 8,
  gatePassCount: 2,
  gateQueueM: 16,
  /** Metres of stream between the first cow and the last at the moment they start. */
  maxLagM: 96,
  simStepGameS: 0.5,
  offscreenStride: 4,
  viewMarginM: 160,
  calfGapM: 3.4,
  shadeTreeM: 22,
} as const;
