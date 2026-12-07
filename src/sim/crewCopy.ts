/** English and Afrikaans lines for workers, horses, and upkeep. No em or en dashes. */

export type UiLang = "en" | "af";

export const CREW_COPY = {
  people: { en: "People", af: "Mense" },
  horses: { en: "Horses", af: "Perde" },
  breaks: { en: "Breaks", af: "Breekplekke" },
  money: { en: "Money", af: "Geld" },
  hire: { en: "Hire a farmhand", af: "Huur 'n plaaswerker" },
  letGo: { en: "Let go", af: "Laat gaan" },
  noHouse: { en: "No free worker house. Build one before hiring.", af: "Geen oop werkershuis nie. Bou eers een." },
  hired: { en: "Hired.", af: "Gehuur." },
  alreadyMax: { en: "The crew is already as big as this farm can house.", af: "Die span is al so groot as wat die plaas kan huisves." },
  wageLine: { en: "Wages", af: "Lone" },
  rationLine: { en: "Rations", af: "Rantsoen" },
  workerHouse: { en: "worker house", af: "werkershuis" },
  workerHouses: { en: "worker houses", af: "werkershuise" },
  freeSlot: { en: "free slot", af: "oop plek" },
  freeSlots: { en: "free slots", af: "oop plekke" },
  jobsLeft: { en: "jobs left today", af: "take oor vandag" },
  dayFull: { en: "The day is full. That job waits until tomorrow.", af: "Die dag is vol. Daardie taak wag tot more." },
  buyHorse: { en: "Buy a horse", af: "Koop 'n perd" },
  horseLame: { en: "Lame", af: "Kreupel" },
  horseSound: { en: "Sound", af: "Gesond" },
  noHorseCash: { en: "Not enough cash for a horse.", af: "Nie genoeg geld vir 'n perd nie." },
  horseCap: { en: "That is as many horses as the riders need.", af: "Dit is soveel perde as wat die ruiters nodig het." },
  repair: { en: "Repair", af: "Maak reg" },
  later: { en: "Later", af: "Nie nou nie" },
  priorityOff: { en: "Off", af: "Uit" },
  priorityLow: { en: "Low", af: "Laag" },
  priorityNormal: { en: "Normal", af: "Normaal" },
  priorityHigh: { en: "High", af: "Hoog" },
  priorityHint: {
    en: "Off leaves the job. Low, Normal, and High say how soon a worker takes it.",
    af: "Uit los die taak. Laag, Normaal en Hoog sê hoe gou 'n werker dit vat.",
  },
  sellOutCows: {
    en: "This sale leaves no cows on the farm. Sell them anyway?",
    af: "Hierdie verkoping los geen koeie op die plaas nie. Verkoop hulle tog?",
  },
  sellOutBulls: {
    en: "This sale leaves no bulls on the farm. Sell them anyway?",
    af: "Hierdie verkoping los geen bulle op die plaas nie. Verkoop hulle tog?",
  },
  sellAnyway: { en: "Sell anyway", af: "Verkoop tog" },
  keepThem: { en: "Keep them", af: "Hou hulle" },
  stopped: { en: "Stopped", af: "Staan" },
  noCattle: { en: "No cattle left.", af: "Geen beeste oor nie." },
  cattleHerd: { en: "Cattle herd", af: "Beestrop" },
  rainToday: { en: "Rain today", af: "Reën vandag" },
  stormToday: { en: "Storm today", af: "Storm vandag" },
  noRainYet: { en: "No rain recorded yet.", af: "Nog geen reën aangeteken nie." },
  repaired: { en: "Repaired.", af: "Reggemaak." },
  noRepairCrew: { en: "Nobody has a day left for that repair.", af: "Niemand het nog 'n dag vir daardie herstel nie." },
  windmillTitle: { en: "Windmill stopped", af: "Windpomp staan" },
  solarTitle: { en: "Solar pump stopped", af: "Sonpomp staan" },
  troughTitle: { en: "Trough leaking", af: "Krip lek" },
  reservoirTitle: { en: "Reservoir leaking", af: "Reservoir lek" },
  fenceTitle: { en: "Fence down", af: "Heining stukkend" },
  bakkieTitle: { en: "Bakkie will not start", af: "Bakkie wil nie vat nie" },
  windmillBody: {
    en: "The windmill has stopped pumping. The trough will run dry and condition will fall until someone repairs it.",
    af: "Die windpomp pomp nie meer nie. Die krip raak droog en kondisie sak totdat iemand dit regmaak.",
  },
  solarBody: {
    en: "The solar pump has stopped. The trough will run dry until it is repaired.",
    af: "Die sonpomp staan. Die krip raak droog totdat dit reggemaak word.",
  },
  troughBody: {
    en: "A trough is leaking. Cattle at that water point cannot drink properly.",
    af: "'n Krip lek. Beeste by daardie waterpunt kan nie behoorlik drink nie.",
  },
  reservoirBody: {
    en: "A reservoir is leaking. Stored water is running out.",
    af: "'n Reservoir lek. Die opgegaarde water loop uit.",
  },
  fenceBody: {
    en: "A fence section is down. Cattle can slip out until it is repaired.",
    af: "'n Heiningstuk is af. Beeste kan uitglip totdat dit reggemaak word.",
  },
  bakkieBody: {
    en: "The bakkie will not start. Lick and yard runs wait until it is repaired.",
    af: "Die bakkie wil nie vat nie. Lek en werfritte wag totdat dit reggemaak word.",
  },
  langToggle: { en: "Afrikaans", af: "English" },
  playerBusy: { en: "You are out on a job.", af: "Jy is uit op 'n taak." },
  mounted: { en: "On horseback", af: "Perd" },
  onFoot: { en: "On foot", af: "Te voet" },
} as const;

export type CrewCopyKey = keyof typeof CREW_COPY;

export function crewText(lang: UiLang, key: CrewCopyKey): string {
  return CREW_COPY[key][lang];
}
