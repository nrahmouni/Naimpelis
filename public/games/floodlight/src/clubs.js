// The sixteen clubs of the Harbour Cup: their kits (shirt pattern and colours, keeper, terrace
// colours, the banners their fans hang), their usual formation and a playing style. A style nudges
// how the club plays when the computer runs it: pace scales top speed, press scales how often its
// pressers dive in, shoot adds to how eager it is to shoot, and tactic is the mentality it starts
// in (1 balanced, 2 high press).
import { FORMATIONS } from './formations.js';

export const STYLES = {
  balanced: { label: 'All-rounders', pace: 1, press: 1, shoot: 0, tactic: 1 },
  pace: { label: 'Counter-attack pace', pace: 1.05, press: 0.85, shoot: 0.03, tactic: 1 },
  power: { label: 'Long shots & power', pace: 0.97, press: 1.15, shoot: 0.08, tactic: 1 },
  press: { label: 'Relentless high press', pace: 1, press: 1.4, shoot: 0, tactic: 2 },
  wall: { label: 'Patient, sits deep', pace: 0.98, press: 0.7, shoot: 0, tactic: 1 },
};

export const CLUBS = [
  {
    id: 'lanterns', name: 'Harbour Lanterns', short: 'HBL', display: 'LANTERNS', style: 'balanced', formation: '2-3-1', rating: 78,
    pattern: 'hoop', shirt: '#ff5a1f', shirtTrim: '#ffd23f', shorts: '#1b2440', socks: '#ff5a1f', keeper: '#f7e733', ring: '#ff7a2f',
    fans: ['#ff5a1f', '#ffd23f', '#1b2440', '#ffffff'],
    chants: ['LIGHT THE HARBOUR', 'ORANGE TIDE · EST 1911', 'WE ARE THE LANTERNS'],
    players: ['Okafor', 'Brannigan', 'Vesely', 'Tamura', 'Quill', 'Marchetti', 'Adeyemi', 'Lund', 'Ferro'],
  },
  {
    id: 'kestrels', name: 'Northgate Kestrels', short: 'NGK', display: 'KESTRELS', style: 'balanced', formation: '2-3-1', rating: 77,
    pattern: 'sash', shirt: '#19c3d6', shirtTrim: '#ffffff', shorts: '#f4f7fb', socks: '#0e5a7a', keeper: '#b04dff', ring: '#3fe0f0',
    fans: ['#19c3d6', '#ffffff', '#0e5a7a', '#9df3ff'],
    chants: ['KESTRELS FLY HIGH', 'NORTHGATE TILL DAWN', 'TALONS OUT'],
    players: ['Haldane', 'Ibarra', 'Kowal', 'Seo', 'Drummond', 'Achebe', 'Lindqvist', 'Navarro', 'Poole'],
  },
  {
    id: 'foundry', name: 'Ironbridge Foundry', short: 'IBF', display: 'FOUNDRY', style: 'power', formation: '3-2-1', rating: 76,
    pattern: 'stripes', shirt: '#c8102e', shirtTrim: '#1a1a1a', shorts: '#1a1a1a', socks: '#c8102e', keeper: '#39e07a', ring: '#ff3b4f',
    fans: ['#c8102e', '#1a1a1a', '#ffffff', '#ff6b6b'],
    chants: ['FORGED IN IRONBRIDGE', 'RED HOT · EST 1898', 'WE ARE THE FOUNDRY'],
    players: ['Ruddock', 'Esposito', 'Mbeki', 'Varga', 'Thorne', 'Castell', 'Obi', 'Hartigan', 'Wexley'],
  },
  {
    id: 'herons', name: 'Saltmarsh Herons', short: 'SMH', display: 'HERONS', style: 'wall', formation: '3-2-1', rating: 74,
    pattern: 'halves', shirt: '#f4f4f0', shirtTrim: '#1d3c78', shorts: '#1d3c78', socks: '#f4f4f0', keeper: '#ff8c1a', ring: '#9fc4ff',
    fans: ['#f4f4f0', '#1d3c78', '#9fc4ff', '#ffffff'],
    chants: ['SALTMARSH STANDS TALL', 'THE MARSH WALL', 'HERONS NEVER FOLD'],
    players: ['Pembury', 'Aldana', 'Fiske', 'Yamada', 'Corrigan', 'Lessard', 'Mwangi', 'Brodie', 'Halloran'],
  },
  {
    id: 'miners', name: 'Copperhill Miners', short: 'CHM', display: 'MINERS', style: 'press', formation: '2-2-2', rating: 75,
    pattern: 'hoop', shirt: '#22201e', shirtTrim: '#e0a526', shorts: '#e0a526', socks: '#22201e', keeper: '#2fd5ff', ring: '#ffc43a',
    fans: ['#22201e', '#e0a526', '#ffffff', '#7a5a14'],
    chants: ['DIG DEEP COPPERHILL', 'BLACK & GOLD FOREVER', 'WE ARE THE MINERS'],
    players: ['Gallacher', 'Rios', 'Dunmore', 'Petrakis', 'Oyelaran', 'Kemp', 'Sandoval', 'Whitlow', 'Bauer'],
  },
  {
    id: 'rovers', name: 'Duskvale Rovers', short: 'DVR', display: 'ROVERS', style: 'pace', formation: '2-2-2', rating: 73,
    pattern: 'sash', shirt: '#6a2fb8', shirtTrim: '#ffd23f', shorts: '#2a1450', socks: '#6a2fb8', keeper: '#f0f0f0', ring: '#a46bff',
    fans: ['#6a2fb8', '#ffd23f', '#2a1450', '#d8c2ff'],
    chants: ['DUSKVALE AFTER DARK', 'ROVERS ON THE RUN', 'PURPLE NIGHTS'],
    players: ['Ashdown', 'Moreau', 'Kiprono', 'Lyle', 'Fontaine', 'Rasmussen', 'Eze', 'Tolland', 'Varela'],
  },
  {
    id: 'embers', name: 'Ember Street Athletic', short: 'ESA', display: 'EMBERS', style: 'power', formation: '3-1-2', rating: 72,
    pattern: 'stripes', shirt: '#ff3d8b', shirtTrim: '#2b0f2a', shorts: '#2b0f2a', socks: '#ff3d8b', keeper: '#c6ff3a', ring: '#ff70ad',
    fans: ['#ff3d8b', '#2b0f2a', '#ffffff', '#ffb3d1'],
    chants: ['EMBER STREET ON FIRE', 'FAN THE FLAMES', 'PINK & PROUD · EST 1920'],
    players: ['Blackwood', 'Nunez', 'Ferreira', 'Halvorsen', 'Odhiambo', 'Prentice', 'Takeda', 'Lomax', 'Dragan'],
  },
  {
    id: 'wanderers', name: 'Westpier Wanderers', short: 'WPW', display: 'WANDERERS', style: 'pace', formation: '2-3-1', rating: 71,
    pattern: 'halves', shirt: '#ffe23a', shirtTrim: '#1f4fd1', shorts: '#1f4fd1', socks: '#ffe23a', keeper: '#e8384f', ring: '#fff07a',
    fans: ['#ffe23a', '#1f4fd1', '#ffffff', '#fff6b0'],
    chants: ['WESTPIER WANDERERS', 'YELLOW SEA ROAR', 'WALK ON THE PIER'],
    players: ['Calloway', 'Ortega', 'Szabo', 'Nakamura', 'Ellery', 'Bassey', 'Quintero', 'Marsh', 'Delacroix'],
  },
  {
    id: 'mariners', name: 'Southdock Mariners', short: 'SDM', display: 'MARINERS', style: 'wall', formation: '3-2-1', rating: 70,
    pattern: 'hoop', shirt: '#17295a', shirtTrim: '#ffffff', shorts: '#ffffff', socks: '#17295a', keeper: '#ffb020', ring: '#5b86ff',
    fans: ['#17295a', '#ffffff', '#5b86ff', '#c9d6ff'],
    chants: ['SOUTHDOCK SETS SAIL', 'NAVY & WHITE ARMY', 'MARINERS ON THE TIDE'],
    players: ['Kerrigan', 'Abara', 'Sully', 'Lindgren', 'Moffat', 'Duarte', 'Okoro', 'Pryce', 'Haugen'],
  },
  {
    id: 'royals', name: 'Kingsmoor Royals', short: 'KMR', display: 'ROYALS', style: 'press', formation: '2-2-2', rating: 74,
    pattern: 'stripes', shirt: '#2448c9', shirtTrim: '#ffffff', shorts: '#ffffff', socks: '#2448c9', keeper: '#ff5ac8', ring: '#5c7dff',
    fans: ['#2448c9', '#ffffff', '#ffd23f', '#a9bbff'],
    chants: ['KINGSMOOR CROWN', 'ROYAL BLUE ARMY', 'LONG LIVE THE ROYALS'],
    players: ['Whitcombe', 'Sorensen', 'Adebayo', 'Kovac', 'Laurent', 'Mbatha', 'Rourke', 'Iwata', 'Benning'],
  },
  {
    id: 'comets', name: 'Brackenford Comets', short: 'BFC', display: 'COMETS', style: 'pace', formation: '3-1-2', rating: 72,
    pattern: 'sash', shirt: '#7d1733', shirtTrim: '#8fd3ff', shorts: '#ffffff', socks: '#7d1733', keeper: '#3cff9a', ring: '#e0406a',
    fans: ['#7d1733', '#8fd3ff', '#ffffff', '#d9809a'],
    chants: ['BRACKENFORD BURNS', 'CLARET & SKY', 'COMETS ON THE RISE'],
    players: ['Faulkner', 'Ruiz', 'Okonjo', 'Strand', 'Delaney', 'Moreno', 'Asante', 'Kirby', 'Volkov'],
  },
  {
    id: 'swifts', name: 'Cloudhaven Swifts', short: 'CHS', display: 'SWIFTS', style: 'balanced', formation: '2-3-1', rating: 73,
    pattern: 'halves', shirt: '#7cc6f2', shirtTrim: '#14305a', shorts: '#14305a', socks: '#7cc6f2', keeper: '#ff6a3d', ring: '#a8dcff',
    fans: ['#7cc6f2', '#14305a', '#ffffff', '#d4efff'],
    chants: ['CLOUDHAVEN FLIES', 'SKY BLUE SKIES', 'SWIFT AS THE WIND'],
    players: ['Penhallow', 'Diallo', 'Marek', 'Sato', 'Gilchrist', 'Aguilar', 'Nwosu', 'Tierney', 'Holm'],
  },
  {
    id: 'granite', name: 'Quarrytown Granite', short: 'QTG', display: 'GRANITE', style: 'wall', formation: '3-2-1', rating: 70,
    pattern: 'stripes', shirt: '#9aa3ad', shirtTrim: '#1b1d21', shorts: '#1b1d21', socks: '#9aa3ad', keeper: '#ffdf2e', ring: '#c9d1da',
    fans: ['#9aa3ad', '#1b1d21', '#ffffff', '#5d646d'],
    chants: ['QUARRYTOWN ROCK', 'SET IN STONE · EST 1902', 'GRANITE WALL'],
    players: ['Blackett', 'Novak', 'Osei', 'Crane', 'Fairburn', 'Lucero', 'Mensah', 'Dorsey', 'Kask'],
  },
  {
    id: 'badgers', name: 'Oakhurst Badgers', short: 'OKB', display: 'BADGERS', style: 'power', formation: '3-1-2', rating: 69,
    pattern: 'hoop', shirt: '#7a4a24', shirtTrim: '#f2e3c6', shorts: '#f2e3c6', socks: '#7a4a24', keeper: '#4de1ff', ring: '#c98a52',
    fans: ['#7a4a24', '#f2e3c6', '#ffffff', '#b07a4a'],
    chants: ['OAKHURST DIGS IN', 'BROWN & CREAM FOREVER', 'BADGERS BITE BACK'],
    players: ['Hollins', 'Ferraz', 'Achterberg', 'Ngata', 'Coulter', 'Ishikawa', 'Bamford', 'Rhee', 'Salo'],
  },
  {
    id: 'corsairs', name: 'Tidewell Corsairs', short: 'TWC', display: 'CORSAIRS', style: 'pace', formation: '2-2-2', rating: 71,
    pattern: 'sash', shirt: '#0f8f8a', shirtTrim: '#111417', shorts: '#111417', socks: '#0f8f8a', keeper: '#ff9a2e', ring: '#2fd0c8',
    fans: ['#0f8f8a', '#111417', '#ffffff', '#7fe0da'],
    chants: ['TIDEWELL RAIDERS', 'TEAL TIDE RISING', 'CORSAIRS AHOY'],
    players: ['Trevelyan', 'Oduya', 'Brandt', 'Quaye', 'Linton', 'Serrano', 'Akande', 'Merriman', 'Falk'],
  },
  {
    id: 'phoenix', name: 'Marrowgate Phoenix', short: 'MGP', display: 'PHOENIX', style: 'power', formation: '2-3-1', rating: 75,
    pattern: 'sash', shirt: '#f5f5f2', shirtTrim: '#d8232a', shorts: '#d8232a', socks: '#f5f5f2', keeper: '#2b2b2b', ring: '#ff5a5a',
    fans: ['#f5f5f2', '#d8232a', '#ffb020', '#ffffff'],
    chants: ['MARROWGATE RISES', 'FROM THE ASHES', 'PHOENIX FLAME'],
    players: ['Ashworth', 'Castillo', 'Ekdahl', 'Mabaso', 'Ritter', 'Vance', 'Ogunleye', 'Hartley', 'Zielinski'],
  },
];

export function styleOf(club) {
  return STYLES[club.style] ?? STYLES.balanced;
}

/** The formation the club usually plays. */
export function formationOf(club) {
  return FORMATIONS[club.formation] ?? FORMATIONS['2-3-1'];
}

/** The club's opponent for a friendly when none is picked: the next club in the list. */
export function defaultRival(index) {
  return (index + 1) % CLUBS.length;
}

/** The club's colour on the dark broadcast graphics: its shirt, or its trim when the shirt is near black. */
export function uiColor(club) {
  const n = parseInt(club.shirt.slice(1), 16);
  const light = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return light < 60 ? club.shirtTrim : club.shirt;
}

/** How far apart two colours are (0 the same, about 440 black against white). */
function colourGap(a, b) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return Math.hypot((x >> 16) - (y >> 16), ((x >> 8) & 255) - ((y >> 8) & 255), (x & 255) - (y & 255));
}

/**
 * The kit the away side wears: its own, or its change kit (shirt and trim swapped) when its
 * shirt would be hard to tell from the home side's.
 */
export function awayKit(home, away) {
  if (colourGap(home.shirt, away.shirt) > 120) return away;
  return { ...away, shirt: away.shirtTrim, shirtTrim: away.shirt, socks: away.shirtTrim, changeKit: true };
}
