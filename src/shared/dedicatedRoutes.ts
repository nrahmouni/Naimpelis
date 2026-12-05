export var PUBLIC_PRODUCTION_DOMAIN = "tvriffan.ai.studio";
export var PUBLIC_PRODUCTION_ORIGIN = `https://${PUBLIC_PRODUCTION_DOMAIN}`;
export function slugify(text2) {
  return String(text2 || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96);
}
export var TV_PACK_MAPPINGS = {
  dazn: {
    slug: "dazn",
    topLevel: true,
    labelEs: "DAZN Espa\xF1a en Directo",
    labelCa: "DAZN Espanya en Directe",
    labelEn: "DAZN Spain Live",
    tvRegion: "es",
    tdtCategory: "dazn",
    footballLiveBrand: "dazn"
  },
  movistar: {
    slug: "movistar",
    topLevel: true,
    labelEs: "Movistar Plus+ en Directo",
    labelCa: "Movistar Plus+ en Directe",
    labelEn: "Movistar Plus+ Live",
    tvRegion: "es",
    tdtCategory: "movistar",
    footballLiveBrand: "movistar"
  },
  tdt: {
    slug: "tdt",
    topLevel: true,
    labelEs: "TDT Espa\xF1a en Directo",
    labelCa: "TDT Espanya en Directe",
    labelEn: "Spain DTT Live",
    tvRegion: "es",
    tdtCategory: "tdt_all"
  },
  generalistas: {
    slug: "generalistas",
    topLevel: false,
    labelEs: "Canales Generalistas (La 1 \xB7 A3 \xB7 T5 \xB7 laSexta)",
    labelCa: "Canals Generalistes (La 1 \xB7 A3 \xB7 T5 \xB7 laSexta)",
    labelEn: "Spain Main Channels (La 1 \xB7 A3 \xB7 T5 \xB7 laSexta)",
    tvRegion: "es",
    tdtCategory: "generalistas"
  },
  beinsports: {
    slug: "beinsports",
    topLevel: true,
    labelEs: "beIN SPORTS en Directo",
    labelCa: "beIN SPORTS en Directe",
    labelEn: "beIN SPORTS Live",
    tvRegion: "ar",
    tdtCategory: "bein_arabic",
    footballLiveBrand: "bein_arabic"
  },
  bein: {
    slug: "beinsports",
    topLevel: true,
    labelEs: "beIN SPORTS en Directo",
    labelCa: "beIN SPORTS en Directe",
    labelEn: "beIN SPORTS Live",
    tvRegion: "ar",
    tdtCategory: "bein_arabic",
    footballLiveBrand: "bein_arabic"
  },
  espn: {
    slug: "espn",
    topLevel: true,
    labelEs: "ESPN en Directo (1\u20137)",
    labelCa: "ESPN en Directe (1\u20137)",
    labelEn: "ESPN Live (1\u20137)",
    tvRegion: "latam",
    tdtCategory: "espn",
    footballLiveBrand: "espn"
  },
  dsports: {
    slug: "dsports",
    topLevel: false,
    labelEs: "DSports DirecTV",
    labelCa: "DSports DirecTV",
    labelEn: "DSports DirecTV",
    tvRegion: "latam",
    tdtCategory: "dsports",
    footballLiveBrand: "dsports"
  },
  adrar: {
    slug: "adrar",
    topLevel: true,
    labelEs: "ADRAR TV Europa",
    labelCa: "ADRAR TV Europa",
    labelEn: "ADRAR TV Europe",
    tvRegion: "adrar_europa",
    tdtCategory: "adrar_europa",
    adrarCountryFilter: "all"
  },
  elahmad: {
    slug: "elahmad",
    topLevel: true,
    labelEs: "Elahmad TV \xB7 Magreb y Golfo",
    labelCa: "Elahmad TV \xB7 Magrib i Golf",
    labelEn: "Elahmad TV \xB7 Maghreb & Gulf",
    tvRegion: "elahmad_mena",
    tdtCategory: "elahmad_mena"
  },
  marruecos: {
    slug: "marruecos",
    topLevel: true,
    labelEs: "Canales de Marruecos (SNRT \xB7 2M \xB7 Arryadia)",
    labelCa: "Canals del Marroc (SNRT \xB7 2M \xB7 Arryadia)",
    labelEn: "Morocco TV Channels",
    tvRegion: "ma",
    tdtCategory: "marruecos"
  },
  documentales: {
    slug: "documentales",
    topLevel: true,
    labelEs: "Documentales y Ciencia (Nat Geo \xB7 Discovery)",
    labelCa: "Documentals i Ci\xE8ncia (Nat Geo \xB7 Discovery)",
    labelEn: "Documentaries & Science",
    tvRegion: "docs",
    tdtCategory: "documentales"
  },
  usa: {
    slug: "usa",
    topLevel: true,
    labelEs: "Canales de EE.UU. (FOX \xB7 CNN \xB7 NBC \xB7 ABC)",
    labelCa: "Canals dels EUA (FOX \xB7 CNN \xB7 NBC \xB7 ABC)",
    labelEn: "USA Live TV",
    tvRegion: "us",
    tdtCategory: "usa_tv"
  },
  europa: {
    slug: "europa",
    topLevel: true,
    labelEs: "Europa, Cine e Infantil",
    labelCa: "Europa, Cinema i Infantil",
    labelEn: "Europe, Movies & Kids TV",
    tvRegion: "eu",
    tdtCategory: "europa_tv"
  },
  famelack: {
    slug: "famelack",
    topLevel: true,
    labelEs: "Cine 24/7 Mundial (Famelack)",
    labelCa: "Cinema 24/7 Mundial (Famelack)",
    labelEn: "World 24/7 Movies (Famelack)",
    tvRegion: "eu",
    tdtCategory: "famelack_movies"
  },
  cricket: {
    slug: "cricket",
    topLevel: true,
    labelEs: "Cricket & Deportes Mundial (Sportzfy)",
    labelCa: "Cricket i Esports Mundial (Sportzfy)",
    labelEn: "World Cricket & Sports",
    tvRegion: "world_cricket",
    tdtCategory: "world_cricket",
    footballLiveBrand: "world_cricket"
  },
  latam: {
    slug: "latam",
    topLevel: true,
    labelEs: "Canales Latam e Internacional",
    labelCa: "Canals Latam i Internacional",
    labelEn: "LatAm & International TV",
    tvRegion: "latam",
    tdtCategory: "all"
  },
  uk: {
    slug: "uk",
    topLevel: false,
    labelEs: "Reino Unido Deportes (Sky Sports \xB7 Eurosport)",
    labelCa: "Regne Unit Esports (Sky Sports \xB7 Eurosport)",
    labelEn: "UK Sports (EN)",
    tvRegion: "uk",
    tdtCategory: "uk_sports",
    footballLiveBrand: "uk_sports"
  },
  china: {
    slug: "china",
    topLevel: false,
    labelEs: "F\xFAtbol China (CCTV-5 \xB7 Guangdong)",
    labelCa: "Futbol Xina (CCTV-5 \xB7 Guangdong)",
    labelEn: "China Football (CCTV-5)",
    tvRegion: "cn",
    tdtCategory: "china_football",
    footballLiveBrand: "china_football"
  },
  espana: {
    slug: "espana",
    topLevel: false,
    labelEs: "Televisi\xF3n de Espa\xF1a en Directo",
    labelCa: "Televisi\xF3 d\u2019Espanya en Directe",
    labelEn: "Spain Live TV",
    tvRegion: "es",
    tdtCategory: "all"
  },
  "kids-tv": {
    slug: "kids-tv",
    topLevel: false,
    labelEs: "Canales Infantiles en Directo",
    labelCa: "Canals Infantils en Directe",
    labelEn: "World Kids Live TV",
    tvRegion: "eu",
    tdtCategory: "kids_world"
  }
};
export function resolveTvPackMapping(slugRaw) {
  const s = slugify(slugRaw);
  if (!s) return null;
  if (TV_PACK_MAPPINGS[s]) return TV_PACK_MAPPINGS[s];
  if (s.startsWith("adrar-")) {
    const country = s.slice("adrar-".length);
    if (["fr", "de", "it", "tr", "uk", "nl", "be", "ru"].includes(country)) {
      return {
        slug: s,
        topLevel: false,
        labelEs: `ADRAR Europa \xB7 ${country.toUpperCase()}`,
        labelCa: `ADRAR Europa \xB7 ${country.toUpperCase()}`,
        labelEn: `ADRAR Europe \xB7 ${country.toUpperCase()}`,
        tvRegion: "adrar_europa",
        tdtCategory: "adrar_europa",
        adrarCountryFilter: country
      };
    }
  }
  return null;
}
export var TOP_CHANNEL_ALIASES = {
  "dazn-laliga": "dazn-laliga",
  "dazn-la-liga": "dazn-laliga",
  "dazn-1": "dazn-1",
  dazn1: "dazn-1",
  "dazn-2": "dazn-2",
  dazn2: "dazn-2",
  "dazn-3": "dazn-3",
  dazn3: "dazn-3",
  "dazn-4": "dazn-4",
  dazn4: "dazn-4",
  "dazn-f1": "dazn-f1",
  daznf1: "dazn-f1",
  "dazn-combat": "dazn-combat",
  "movistar-plus": "mplus-canal",
  "movistar-vamos": "mplus-vamos",
  vamos: "mplus-vamos",
  "movistar-laliga": "mplus-laliga",
  "laliga-tv": "mplus-laliga",
  "movistar-campeones": "mplus-champions",
  "liga-de-campeones": "mplus-champions",
  "movistar-deportes": "mplus-deportes",
  "la-1": "tdt-la1",
  la1: "tdt-la1",
  "la-2": "tdt-la2",
  la2: "tdt-la2",
  "antena-3": "tdt-antena3",
  antena3: "tdt-antena3",
  cuatro: "tdt-cuatro",
  telecinco: "tdt-telecinco",
  lasexta: "tdt-lasexta",
  "la-sexta": "tdt-lasexta",
  teledeporte: "tdt-tdp",
  "real-madrid-tv": "tdt-rmtv",
  "gol-play": "tdt-gol"
};
export var CHANNEL_ID_TO_TOP_ALIAS = {
  "dazn-laliga": "dazn-laliga",
  "dazn-1": "dazn-1",
  "dazn-2": "dazn-2",
  "dazn-3": "dazn-3",
  "dazn-4": "dazn-4",
  "dazn-f1": "dazn-f1",
  "dazn-combat": "dazn-combat",
  "mplus-canal": "movistar-plus",
  "mplus-vamos": "vamos",
  "mplus-laliga": "movistar-laliga",
  "mplus-champions": "movistar-campeones",
  "mplus-deportes": "movistar-deportes",
  "tdt-la1": "la-1",
  "tdt-la2": "la-2",
  "tdt-antena3": "antena-3",
  "tdt-cuatro": "cuatro",
  "tdt-telecinco": "telecinco",
  "tdt-lasexta": "lasexta",
  "tdt-tdp": "teledeporte",
  "tdt-rmtv": "real-madrid-tv",
  "tdt-gol": "gol-play"
};
export var FOOTBALL_SCOPE_MAP = {
  hoy: {
    scope: "hoy",
    labelEs: "F\xFAtbol Hoy \xB7 Partidos y Horarios",
    labelCa: "Futbol Avui \xB7 Partits i Horaris",
    labelEn: "Football Today \xB7 Fixtures & Live TV",
    dayOffset: 0,
    futbolTab: "matches"
  },
  manana: {
    scope: "manana",
    labelEs: "F\xFAtbol Ma\xF1ana \xB7 Horarios y Canales",
    labelCa: "Futbol Dem\xE0 \xB7 Horaris i Canals",
    labelEn: "Football Tomorrow \xB7 Schedule",
    dayOffset: 1,
    statusTab: "all",
    futbolTab: "matches"
  },
  ayer: {
    scope: "ayer",
    labelEs: "F\xFAtbol Ayer \xB7 Resultados",
    labelCa: "Futbol Ahir \xB7 Resultats",
    labelEn: "Football Yesterday \xB7 Results",
    dayOffset: -1,
    statusTab: "all",
    futbolTab: "matches"
  },
  "en-vivo": {
    scope: "en-vivo",
    labelEs: "F\xFAtbol En Vivo Ahora",
    labelCa: "Futbol En Directe Ara",
    labelEn: "Live Football Now",
    dayOffset: 0,
    statusTab: "live",
    futbolTab: "matches"
  },
  directo: {
    scope: "en-vivo",
    labelEs: "F\xFAtbol En Vivo Ahora",
    labelCa: "Futbol En Directe Ara",
    labelEn: "Live Football Now",
    dayOffset: 0,
    statusTab: "live",
    futbolTab: "matches"
  },
  laliga: {
    scope: "laliga",
    labelEs: "LaLiga EA Sports \xB7 Partidos y TV",
    labelCa: "LaLiga EA Sports \xB7 Partits i TV",
    labelEn: "LaLiga EA Sports \xB7 Matches & TV",
    leagueFilter: "laliga",
    futbolTab: "matches"
  },
  hypermotion: {
    scope: "hypermotion",
    labelEs: "LaLiga Hypermotion",
    labelCa: "LaLiga Hypermotion",
    labelEn: "LaLiga Hypermotion",
    leagueFilter: "hypermotion",
    futbolTab: "matches"
  },
  champions: {
    scope: "champions",
    labelEs: "UEFA Champions League \xB7 Partidos y Canales",
    labelCa: "UEFA Champions League \xB7 Partits i Canals",
    labelEn: "UEFA Champions League \xB7 Matches & TV",
    leagueFilter: "champions",
    futbolTab: "matches"
  },
  premier: {
    scope: "premier",
    labelEs: "Premier League \xB7 Partidos y TV",
    labelCa: "Premier League \xB7 Partits i TV",
    labelEn: "Premier League \xB7 Matches & TV",
    leagueFilter: "premier",
    futbolTab: "matches"
  },
  "europa-league": {
    scope: "europa-league",
    labelEs: "UEFA Europa League",
    labelCa: "UEFA Europa League",
    labelEn: "UEFA Europa League",
    leagueFilter: "europa",
    futbolTab: "matches"
  },
  europa: {
    scope: "europa-league",
    labelEs: "UEFA Europa League",
    labelCa: "UEFA Europa League",
    labelEn: "UEFA Europa League",
    leagueFilter: "europa",
    futbolTab: "matches"
  },
  "serie-a": {
    scope: "serie-a",
    labelEs: "Serie A Italia",
    labelCa: "Serie A It\xE0lia",
    labelEn: "Italian Serie A",
    leagueFilter: "serie a",
    futbolTab: "matches"
  },
  bundesliga: {
    scope: "bundesliga",
    labelEs: "Bundesliga",
    labelCa: "Bundesliga",
    labelEn: "Bundesliga",
    leagueFilter: "bundesliga",
    futbolTab: "matches"
  },
  selecciones: {
    scope: "selecciones",
    labelEs: "Selecciones y Mundial",
    labelCa: "Seleccions i Mundial",
    labelEn: "Internationals & World Cup",
    leagueFilter: "world",
    futbolTab: "matches"
  },
  barcelona: {
    scope: "barcelona",
    labelEs: "FC Barcelona \xB7 Pr\xF3ximos Partidos",
    labelCa: "FC Barcelona \xB7 Pr\xF2xims Partits",
    labelEn: "FC Barcelona \xB7 Fixtures",
    searchQuery: "barcelona",
    statusTab: "all",
    futbolTab: "matches"
  },
  barca: {
    scope: "barcelona",
    labelEs: "FC Barcelona \xB7 Pr\xF3ximos Partidos",
    labelCa: "FC Barcelona \xB7 Pr\xF2xims Partits",
    labelEn: "FC Barcelona \xB7 Fixtures",
    searchQuery: "barcelona",
    statusTab: "all",
    futbolTab: "matches"
  },
  "real-madrid": {
    scope: "real-madrid",
    labelEs: "Real Madrid \xB7 Pr\xF3ximos Partidos",
    labelCa: "Real Madrid \xB7 Pr\xF2xims Partits",
    labelEn: "Real Madrid \xB7 Fixtures",
    searchQuery: "real madrid",
    statusTab: "all",
    futbolTab: "matches"
  },
  "barca-madrid": {
    scope: "barca-madrid",
    labelEs: "Bar\xE7a y Real Madrid \xB7 Calendario",
    labelCa: "Bar\xE7a i Real Madrid \xB7 Calendari",
    labelEn: "Bar\xE7a & Real Madrid \xB7 Schedule",
    searchQuery: "barca madrid",
    statusTab: "all",
    futbolTab: "matches"
  },
  canales: {
    scope: "canales",
    labelEs: "Canales de F\xFAtbol 24/7 en Directo",
    labelCa: "Canals de Futbol 24/7 en Directe",
    labelEn: "24/7 Live Football Channels",
    futbolTab: "channels"
  }
};
export var GAME_SLUG_TO_ID = {
  billar: "pool",
  pool: "pool",
  "8-ball": "pool",
  pinturillo: "pinturillo",
  poker: "poker",
  blackjack: "blackjack",
  chapas: "chapas",
  "futbol-chapas": "chapas",
  headsoccer: "headsoccer",
  "head-soccer": "headsoccer",
  parchis: "parchis",
  uno: "uno",
  chess: "chess",
  ajedrez: "chess",
  checkers: "checkers",
  damas: "checkers",
  connect4: "connect4",
  conecta4: "connect4",
  "conecta-4": "connect4",
  penaltis: "penalty",
  penalty: "penalty",
  "penaltis-mundial": "penalty",
  coches: "racing3d",
  "coches-3d": "racing3d",
  racing: "racing3d",
  racing3d: "racing3d",
  "nitro-gp": "racing3d",
  f1: "racing3d",
  "air-hockey": "gyrohockey",
  "hockey-gyro": "gyrohockey",
  gyrohockey: "gyrohockey",
  "galaxia-gyro": "gyrospace",
  "space-gyro": "gyrospace",
  "nave-3d": "gyrospace",
  gyrospace: "gyrospace",
  "bolos-gyro": "gyrobowling",
  "bowling-gyro": "gyrobowling",
  bolos: "gyrobowling",
  bowling: "gyrobowling",
  gyrobowling: "gyrobowling",
  "tenis-gyro": "gyrotennis",
  "tennis-gyro": "gyrotennis",
  gyrotennis: "gyrotennis",
  "laberinto-gyro": "gyrolab",
  "labyrinth-gyro": "gyrolab",
  "esfera-gyro": "gyrolab",
  gyrolab: "gyrolab",
  pingpong: "pingpong",
  "ping-pong": "pingpong",
  tenis: "pingpong",
  soccerpong: "soccerpong",
  "futbol-pong": "soccerpong",
  "soccer-pong": "soccerpong",
  bomberman: "bomberman",
  "bomberman-party": "bomberman",
  pacman: "pacman",
  "pac-man": "pacman",
  laberinto: "pacman",
  tetris: "tetris",
  hextris: "hextris",
  "2048": "game2048",
  game2048: "game2048",
  flappy: "flappy",
  "clumsy-bird": "flappy",
  pajaro: "flappy",
  hexgl: "hexgl",
  "hex-gl": "hexgl",
  arkanoid: "arkanoid",
  brickit: "arkanoid",
  invaders: "invaders",
  "space-invaders": "invaders",
  marcianitos: "invaders",
  tvtrivia: "tvtrivia",
  "quiz-tv": "tvtrivia",
  quiz: "tvtrivia",
  trivia: "tvtrivia"
};
export var GAME_ID_TO_SLUG = {
  pool: "billar",
  pinturillo: "pinturillo",
  poker: "poker",
  blackjack: "blackjack",
  chapas: "chapas",
  headsoccer: "head-soccer",
  penalty: "penaltis",
  racing3d: "coches-3d",
  gyrohockey: "air-hockey",
  gyrospace: "galaxia-gyro",
  gyrobowling: "bolos-gyro",
  gyrotennis: "tenis-gyro",
  gyrolab: "laberinto-gyro",
  pingpong: "ping-pong",
  soccerpong: "futbol-pong",
  bomberman: "bomberman",
  pacman: "pacman",
  tetris: "tetris",
  hextris: "hextris",
  game2048: "2048",
  flappy: "flappy",
  hexgl: "hexgl",
  arkanoid: "arkanoid",
  invaders: "invaders",
  tvtrivia: "quiz-tv",
  parchis: "parchis",
  uno: "uno",
  chess: "ajedrez",
  checkers: "damas",
  connect4: "conecta4"
};
export var GAME_TITLES = {
  pool: { es: "Billar 8-Ball", ca: "Billar 8-Ball", en: "8-Ball Pool" },
  pinturillo: { es: "Pinturillo", ca: "Pinturillo", en: "Pinturillo" },
  poker: { es: "Texas Hold\u2019em Poker", ca: "Texas Hold\u2019em Poker", en: "Texas Hold\u2019em Poker" },
  blackjack: { es: "Blackjack 21", ca: "Blackjack 21", en: "Blackjack 21" },
  chapas: { es: "F\xFAtbol Chapas", ca: "Futbol Xapes", en: "Bottlecap Football" },
  headsoccer: { es: "Head Soccer", ca: "Head Soccer", en: "Head Soccer" },
  penalty: { es: "Penaltis Mundial Pro", ca: "Penals Mundial Pro", en: "World Cup Penalties Pro" },
  racing3d: { es: "Nitro GP 3D \xB7 Volante M\xF3vil", ca: "Nitro GP 3D \xB7 Volant M\xF2bil", en: "Nitro GP 3D \xB7 Phone Wheel" },
  gyrohockey: { es: "Neon Air Hockey Gyro", ca: "Neon Air Hockey Gyro", en: "Neon Air Hockey Gyro" },
  gyrospace: { es: "Galaxia Interceptor Gyro", ca: "Gal\xE0xia Interceptor Gyro", en: "Galaxy Interceptor Gyro" },
  gyrobowling: { es: "Bolos Pro 3D Gyro", ca: "Bitlles Pro 3D Gyro", en: "Pro 3D Gyro Bowling" },
  gyrotennis: { es: "Tenis Slam Pro 2P", ca: "Tennis Slam Pro 2P", en: "Tennis Slam Pro 2P" },
  gyrolab: { es: "Laberinto Esfera 3D", ca: "Laberint Esfera 3D", en: "Sphere Labyrinth 3D" },
  pingpong: { es: "Ping Pong Pro 2P \xB7 Raqueta M\xF3vil", ca: "Ping Pong Pro 2P \xB7 Raqueta M\xF2bil", en: "Ping Pong Pro 2P \xB7 Mobile Racket" },
  soccerpong: { es: "F\xFAtbol Pong 3D \xB7 1P / 2P", ca: "Futbol Pong 3D \xB7 1P / 2P", en: "Soccer Pong 3D \xB7 1P / 2P" },
  bomberman: { es: "Bomberman Party Arena", ca: "Bomberman Party Arena", en: "Bomberman Party Arena" },
  pacman: { es: "Pac-Man Arcade HD", ca: "Pac-Man Arcade HD", en: "Pac-Man Arcade HD" },
  tetris: { es: "Tetris Sprint TV", ca: "Tetris Sprint TV", en: "Tetris Sprint TV" },
  hextris: { es: "Hextris Neon TV", ca: "Hextris Neon TV", en: "Hextris Neon TV" },
  game2048: { es: "2048 TV Edition", ca: "2048 TV Edition", en: "2048 TV Edition" },
  flappy: { es: "Clumsy Bird TV", ca: "Clumsy Bird TV", en: "Clumsy Bird TV" },
  hexgl: { es: "HexGL Hover 3D", ca: "HexGL Hover 3D", en: "HexGL Hover 3D" },
  arkanoid: { es: "BrickIt Arkanoid Neon", ca: "BrickIt Arkanoid Neon", en: "BrickIt Arkanoid Neon" },
  invaders: { es: "Space Invaders Retro", ca: "Space Invaders Retro", en: "Space Invaders Retro" },
  tvtrivia: { es: "Riffan TV Quiz Show", ca: "Riffan TV Quiz Show", en: "Riffan TV Quiz Show" },
  parchis: { es: "Parch\xEDs", ca: "Parx\xEDs", en: "Parch\xEDs" },
  uno: { es: "UNO", ca: "UNO", en: "UNO" },
  chess: { es: "Ajedrez", ca: "Escacs", en: "Chess" },
  checkers: { es: "Damas", ca: "Dames", en: "Checkers" },
  connect4: { es: "Conecta 4", ca: "Connecta 4", en: "Connect 4" }
};
export var DEDICATED_WORLD_ROUTES = /* @__PURE__ */ new Set([
  "cine",
  "series",
  "directo",
  "canales",
  "futbol",
  "juegos",
  "youtube",
  "clipbox",
  "rbtv",
  "belix",
  "hktw",
  "hk-taiwan",
  "china",
  "cn",
  "atresplayer",
  "movistar-dazn",
  "dazn-movistar",
  "champions",
  "multichampions",
  "musica",
  "music",
  "servidor",
  "servidores",
  "mas",
  "drive",
  "mi-drive",
  "elecciones-29n",
  "elecciones",
  "especial-29n",
  "pactometro"
]);
export var SYSTEM_RESERVED_SLUGS = /* @__PURE__ */ new Set([
  "api",
  "assets",
  "src",
  "public",
  "dist",
  "ws",
  "favicon",
  "manifest",
  "sw",
  "epg",
  "riffantv",
  "tv",
  "tvlg",
  "lgtv",
  "ads",
  "naimcine-ads",
  "auth-bridge",
  "design-system",
  "admin",
  "studio",
  "react",
  "samsung",
  "webos",
  "lg",
  "volante",
  "controller",
  "proyectar",
  "cast",
  "aircast",
  "sala",
  "s",
  "r",
  "pelicula",
  "serie",
  "canal",
  "pack",
  "partido",
  "gol",
  "goal",
  "clip"
]);
export var ALL_RESERVED_SLUGS = /* @__PURE__ */ new Set([
  ...SYSTEM_RESERVED_SLUGS,
  ...DEDICATED_WORLD_ROUTES,
  ...Object.keys(TV_PACK_MAPPINGS),
  ...Object.keys(TOP_CHANNEL_ALIASES),
  ...Object.keys(GAME_SLUG_TO_ID),
  "hoy",
  "manana",
  "laliga",
  "champions",
  "premier",
  "barcelona",
  "real-madrid"
]);
export function parseLeadingTmdbId(idOrSlug) {
  const clean = decodeURIComponent(String(idOrSlug || "")).trim();
  const m = clean.match(/^(\d{1,10})(?:-|$)/);
  if (!m) return void 0;
  const num = Number(m[1]);
  return Number.isFinite(num) && num > 0 ? num : void 0;
}
export function parseSeasonSegment(raw) {
  if (!raw) return void 0;
  const clean = decodeURIComponent(raw).trim().toLowerCase();
  const m = clean.match(/^(?:t|s|temporada-?|season-?)?(\d{1,3})$/);
  if (!m) return void 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 ? n : void 0;
}
export function parseEpisodeSegment(raw) {
  if (!raw) return void 0;
  const clean = decodeURIComponent(raw).trim().toLowerCase();
  const m = clean.match(/^(?:e|c|cap-?|ep-?|episodio-?)?(\d{1,4})$/);
  if (!m) return void 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 ? n : void 0;
}
export function parseAppRoute(pathname, search = "") {
  const cleanSearch = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(cleanSearch);
  const rawRoomParam = params.get("room")?.trim().toLowerCase() || "";
  const queryRoomId = rawRoomParam && /^[a-z0-9-_]{2,32}$/.test(rawRoomParam) && !ALL_RESERVED_SLUGS.has(rawRoomParam) ? rawRoomParam : void 0;
  const rawGame = params.get("game")?.trim().toLowerCase() || "";
  const queryGameType = /^[a-z0-9_-]{2,24}$/.test(rawGame) ? rawGame : void 0;
  const isTvMode = params.get("tv") === "1";
  const rawTrackParam = params.get("track")?.trim();
  const parsedTrackIndex = rawTrackParam && /^\d+$/.test(rawTrackParam) ? Number.parseInt(rawTrackParam, 10) : void 0;
  const queryChannelParam = params.get("channel")?.trim() || void 0;
  const querySignalParam = params.get("signal")?.trim() || void 0;
  const musicTrackParam = rawTrackParam || void 0;
  const musicQuery = params.get("musicq")?.trim() || void 0;
  const segments = String(pathname || "/").split("/").map((s) => decodeURIComponent(s).trim()).filter(Boolean);
  const seg0 = (segments[0] || "").toLowerCase();
  const seg1 = (segments[1] || "").toLowerCase();
  const seg2 = (segments[2] || "").toLowerCase();
  const seg3 = (segments[3] || "").toLowerCase();
  if (params.get("authbridge") === "1" || seg0 === "auth-bridge") {
    return { kind: "system", systemType: "auth-bridge", roomId: queryRoomId };
  }
  if (params.get("ads") === "1" || seg0 === "ads" || seg0 === "naimcine-ads") {
    return { kind: "system", systemType: "ads", roomId: queryRoomId };
  }
  if (seg0 === "design-system") {
    return { kind: "system", systemType: "design-system", roomId: queryRoomId };
  }
  if (seg0 === "admin") {
    return { kind: "system", systemType: "admin", roomId: queryRoomId };
  }
  if (seg0 === "studio") {
    return { kind: "system", systemType: "studio", roomId: queryRoomId };
  }
  if (seg0 === "react") {
    const isSelfCheck = seg1 === "selfcheck" || params.get("selfcheck") === "1";
    const semanticSubPages = /* @__PURE__ */ new Set([
      "bootcamp",
      "simulacro",
      "practica",
      "progreso",
      "selfcheck",
      "reto"
    ]);
    let challengeParam = params.get("challenge")?.trim() || void 0;
    if (!isSelfCheck && !challengeParam) {
      if (seg1 === "reto" && segments[2]) {
        challengeParam = segments[2];
      } else if (seg1 && !semanticSubPages.has(seg1)) {
        challengeParam = segments[1];
      }
    }
    return {
      kind: "system",
      systemType: "react",
      roomId: queryRoomId,
      challengeId: isSelfCheck ? void 0 : challengeParam,
      reactSubRoute: isSelfCheck ? "selfcheck" : "lab"
    };
  }
  if (seg0 === "samsung" || params.get("samsung") === "1") {
    return { kind: "system", systemType: "samsung", roomId: queryRoomId };
  }
  if (seg0 === "webos" || seg0 === "lg" || params.get("webos") === "1") {
    return { kind: "system", systemType: "webos", roomId: queryRoomId };
  }
  if (seg0 === "volante" || seg0 === "controller" || params.get("volante") === "1") {
    const rawPair = (params.get("pair") || "").replace(/\D/g, "").slice(0, 4);
    return {
      kind: "system",
      systemType: "controller",
      roomId: queryRoomId,
      pairCode: rawPair.length === 4 ? rawPair : void 0
    };
  }
  if (seg0 === "proyectar" || seg0 === "cast" || seg0 === "aircast" || params.get("proyectar") === "1" || params.get("cast") === "1") {
    const rawCastCode = (params.get("code") || params.get("pair") || "").replace(/\D/g, "").slice(0, 4);
    return {
      kind: "system",
      systemType: "cast",
      roomId: queryRoomId,
      castCode: rawCastCode.length === 4 ? rawCastCode : void 0
    };
  }
  if (params.get("tvpair") === "1" || seg0 === "tv" || seg0 === "tvlg" || seg0 === "lgtv") {
    return { kind: "system", systemType: "tv", roomId: queryRoomId };
  }
  if (segments.length === 0) {
    if (musicTrackParam || musicQuery) {
      return {
        kind: "world",
        world: "music",
        musicTrackParam,
        musicQuery,
        roomId: queryRoomId
      };
    }
    if (queryRoomId) {
      return { kind: "room", roomId: queryRoomId, gameType: queryGameType, isTvMode };
    }
    return { kind: "home" };
  }
  if (segments.length === 2 && (seg0 === "s" || seg0 === "r" || seg0 === "sala")) {
    if (!seg1.includes(".") && /^[a-z0-9-_]{2,32}$/.test(seg1) && !ALL_RESERVED_SLUGS.has(seg1)) {
      return { kind: "room", roomId: seg1, gameType: queryGameType, isTvMode };
    }
  }
  if (segments.length === 1 && seg0 === "sala") {
    if (queryRoomId) {
      return { kind: "room", roomId: queryRoomId, gameType: queryGameType, isTvMode };
    }
  }
  if (seg0 === "pelicula" && segments[1]) {
    const idOrSlug = segments[1];
    return {
      kind: "movie",
      idOrSlug,
      tmdbId: parseLeadingTmdbId(idOrSlug),
      roomId: queryRoomId
    };
  }
  if (seg0 === "serie" && segments[1]) {
    const idOrSlug = segments[1];
    const seasonFromPath = parseSeasonSegment(seg2);
    const epFromPath = parseEpisodeSegment(seg3);
    const seasonFromQuery = parseSeasonSegment(params.get("t") || params.get("season"));
    const epFromQuery = parseEpisodeSegment(params.get("e") || params.get("episode"));
    return {
      kind: "series",
      idOrSlug,
      tmdbId: parseLeadingTmdbId(idOrSlug),
      season: seasonFromPath ?? seasonFromQuery,
      episode: epFromPath ?? epFromQuery,
      roomId: queryRoomId
    };
  }
  if (seg0 === "canal" && segments[1]) {
    const slug = slugify(segments[1]);
    return {
      kind: "channel",
      channelSlug: slug || seg1,
      channelIdAlias: TOP_CHANNEL_ALIASES[slug],
      signalParam: querySignalParam || queryChannelParam,
      trackIndex: parsedTrackIndex,
      roomId: queryRoomId
    };
  }
  if (seg0 === "pack" && segments[1]) {
    const mapped = resolveTvPackMapping(seg1);
    if (mapped) {
      return { kind: "pack", packSlug: mapped.slug, pack: mapped, roomId: queryRoomId };
    }
  }
  if (seg0 === "partido" && segments[1]) {
    return {
      kind: "match",
      matchIdOrSlug: segments.slice(1).join("/"),
      channelParam: queryChannelParam,
      signalParam: querySignalParam,
      trackIndex: parsedTrackIndex,
      roomId: queryRoomId
    };
  }
  if ((seg0 === "gol" || seg0 === "goal" || seg0 === "clip") && segments[1]) {
    return {
      kind: "goalClip",
      clipId: segments[1],
      roomId: queryRoomId
    };
  }
  if (seg0 === "futbol") {
    if (seg1) {
      const cfg = FOOTBALL_SCOPE_MAP[slugify(seg1)] || FOOTBALL_SCOPE_MAP[seg1];
      if (cfg) {
        return { kind: "footballScope", scope: cfg.scope, config: cfg, roomId: queryRoomId };
      }
      return {
        kind: "footballScope",
        scope: slugify(seg1),
        config: {
          scope: slugify(seg1),
          labelEs: `F\xFAtbol \xB7 ${segments[1]}`,
          labelCa: `Futbol \xB7 ${segments[1]}`,
          labelEn: `Football \xB7 ${segments[1]}`,
          searchQuery: segments[1].replace(/-/g, " "),
          statusTab: "all",
          futbolTab: "matches"
        },
        roomId: queryRoomId
      };
    }
    return { kind: "world", world: "futbol", futbolTab: "matches", roomId: queryRoomId };
  }
  if (seg0 === "juegos") {
    if (seg1) {
      const norm = slugify(seg1);
      const mappedGameId = GAME_SLUG_TO_ID[norm] || GAME_SLUG_TO_ID[seg1];
      if (mappedGameId) {
        return {
          kind: "game",
          gameSlug: GAME_ID_TO_SLUG[mappedGameId] || norm,
          gameId: mappedGameId,
          roomId: queryRoomId
        };
      }
    }
    return { kind: "world", world: "juegos", roomId: queryRoomId };
  }
  if (seg0 === "cine") {
    return {
      kind: "world",
      world: "cine",
      cineTab: "movies",
      cineCategory: seg1 || void 0,
      cineCastellano: seg1 === "vose" || seg1 === "en" ? false : void 0,
      roomId: queryRoomId
    };
  }
  if (seg0 === "series") {
    return {
      kind: "world",
      world: "cine",
      cineTab: "series",
      cineCategory: seg1 || void 0,
      cineCastellano: seg1 === "vose" || seg1 === "en" ? false : void 0,
      roomId: queryRoomId
    };
  }
  if (seg0 === "directo" || seg0 === "canales") {
    if (seg1) {
      const pack = resolveTvPackMapping(seg1);
      if (pack) {
        return { kind: "pack", packSlug: pack.slug, pack, roomId: queryRoomId };
      }
    }
    return { kind: "world", world: "tv", roomId: queryRoomId };
  }
  if (seg0 === "youtube") {
    return { kind: "world", world: "youtube", roomId: queryRoomId };
  }
  if (seg0 === "clipbox") {
    return { kind: "world", world: "cine", cineTab: "movies", roomId: queryRoomId };
  }
  if (seg0 === "rbtv") {
    return { kind: "world", world: "futbol", roomId: queryRoomId };
  }
  if (seg0 === "belix") {
    return { kind: "world", world: "belix", roomId: queryRoomId };
  }
  if (seg0 === "hktw" || seg0 === "hk-taiwan") {
    return { kind: "world", world: "hktw", roomId: queryRoomId };
  }
  if (seg0 === "china" || seg0 === "cn") {
    return { kind: "world", world: "china", roomId: queryRoomId };
  }
  if (seg0 === "atresplayer") {
    return { kind: "world", world: "atresplayer", roomId: queryRoomId };
  }
  if (seg0 === "movistar-dazn" || seg0 === "dazn-movistar") {
    return { kind: "world", world: "movistardazn", roomId: queryRoomId };
  }
  if (seg0 === "champions" || seg0 === "multichampions") {
    return { kind: "world", world: "champions", roomId: queryRoomId };
  }
  if (seg0 === "musica" || seg0 === "music") {
    return {
      kind: "world",
      world: "music",
      musicTrackParam,
      musicQuery,
      roomId: queryRoomId
    };
  }
  if (seg0 === "servidor" || seg0 === "servidores") {
    const serverSlug = seg1 ? slugify(seg1) : "shark-pro";
    return {
      kind: "world",
      world: "server",
      serverId: serverSlug === "todos" ? "all" : serverSlug || "shark-pro",
      roomId: queryRoomId
    };
  }
  if (seg0 === "mas") {
    return { kind: "world", world: "mas", roomId: queryRoomId };
  }
  if (seg0 === "drive" || seg0 === "mi-drive") {
    return { kind: "world", world: "drive", roomId: queryRoomId };
  }
  if (seg0 === "elecciones-29n" || seg0 === "elecciones" || seg0 === "especial-29n" || seg0 === "pactometro") {
    return {
      kind: "world",
      world: "elecciones29n",
      eleccionesTab: seg0 === "pactometro" || seg1 === "pactometro" ? "pactometro" : "escrutinio",
      roomId: queryRoomId
    };
  }
  if (segments.length === 1) {
    const norm = slugify(seg0);
    const topPack = resolveTvPackMapping(norm || seg0);
    if (topPack) {
      return { kind: "pack", packSlug: topPack.slug, pack: topPack, roomId: queryRoomId };
    }
    if (TOP_CHANNEL_ALIASES[norm] || TOP_CHANNEL_ALIASES[seg0]) {
      return {
        kind: "channel",
        channelSlug: norm || seg0,
        channelIdAlias: TOP_CHANNEL_ALIASES[norm] || TOP_CHANNEL_ALIASES[seg0],
        signalParam: querySignalParam || queryChannelParam,
        trackIndex: parsedTrackIndex,
        roomId: queryRoomId
      };
    }
    if (GAME_SLUG_TO_ID[norm] || GAME_SLUG_TO_ID[seg0]) {
      const gid = GAME_SLUG_TO_ID[norm] || GAME_SLUG_TO_ID[seg0];
      return {
        kind: "game",
        gameSlug: GAME_ID_TO_SLUG[gid] || norm,
        gameId: gid,
        roomId: queryRoomId
      };
    }
    if (!seg0.includes(".") && !ALL_RESERVED_SLUGS.has(seg0) && /^[a-z0-9-_]{2,32}$/.test(seg0)) {
      return { kind: "room", roomId: seg0, gameType: queryGameType, isTvMode };
    }
  }
  if (queryRoomId) {
    return { kind: "room", roomId: queryRoomId, gameType: queryGameType, isTvMode };
  }
  return { kind: "home" };
}
export function buildCanonicalRoute(input, opts) {
  let basePath = "/";
  switch (input.kind) {
    case "home":
      basePath = "/";
      break;
    case "world":
      if (input.world === "cine") {
        const root = input.cineTab === "series" ? "/series" : "/cine";
        basePath = input.cineCategory ? `${root}/${slugify(input.cineCategory)}` : root;
      } else if (input.world === "futbol") {
        basePath = input.futbolTab === "channels" ? "/futbol/canales" : "/futbol";
      } else if (input.world === "champions") {
        basePath = "/champions";
      } else if (input.world === "tv") {
        basePath = "/directo";
      } else if (input.world === "juegos") {
        basePath = "/juegos";
      } else if (input.world === "youtube") {
        basePath = "/youtube";
      } else if (input.world === "clipbox") {
        basePath = "/cine";
      } else if (input.world === "rbtv") {
        basePath = "/futbol";
      } else if (input.world === "belix") {
        basePath = "/belix";
      } else if (input.world === "hktw") {
        basePath = "/hk-taiwan";
      } else if (input.world === "china") {
        basePath = "/china";
      } else if (input.world === "atresplayer") {
        basePath = "/atresplayer";
      } else if (input.world === "movistardazn") {
        basePath = "/movistar-dazn";
      } else if (input.world === "music") {
        basePath = "/musica";
      } else if (input.world === "server") {
        const cleanId = input.serverId ? slugify(input.serverId) : "";
        basePath = cleanId === "all" ? "/servidor/todos" : cleanId ? `/servidor/${cleanId}` : "/servidor";
      } else if (input.world === "mas") {
        basePath = "/mas";
      } else if (input.world === "drive") {
        basePath = "/drive";
      } else if (input.world === "elecciones29n") {
        basePath = input.eleccionesTab === "pactometro" ? "/pactometro" : "/elecciones-29n";
      }
      break;
    case "movie": {
      const titleSlug = input.title ? slugify(input.title) : "";
      if (input.tmdbId && input.tmdbId > 0) {
        basePath = titleSlug ? `/pelicula/${input.tmdbId}-${titleSlug}` : `/pelicula/${input.tmdbId}`;
      } else {
        basePath = `/pelicula/${titleSlug || slugify(input.id || "pelicula")}`;
      }
      break;
    }
    case "series": {
      const titleSlug = input.title ? slugify(input.title) : "";
      const baseSlug = input.tmdbId && input.tmdbId > 0 ? titleSlug ? `${input.tmdbId}-${titleSlug}` : String(input.tmdbId) : titleSlug || slugify(input.id || "serie");
      let suffix = "";
      if (input.season && input.season > 0) {
        suffix += `/t${input.season}`;
        if (input.episode && input.episode > 0) {
          suffix += `/e${input.episode}`;
        }
      }
      basePath = `/serie/${baseSlug}${suffix}`;
      break;
    }
    case "channel": {
      const topAlias = CHANNEL_ID_TO_TOP_ALIAS[input.id];
      if (topAlias) {
        basePath = `/${topAlias}`;
      } else {
        const chSlug = slugify(input.name || input.id);
        if (TOP_CHANNEL_ALIASES[chSlug]) {
          basePath = `/${chSlug}`;
        } else {
          basePath = `/canal/${chSlug || slugify(input.id)}`;
        }
      }
      break;
    }
    case "pack": {
      const mapped = resolveTvPackMapping(input.packSlug);
      if (mapped?.topLevel) {
        basePath = `/${mapped.slug}`;
      } else {
        basePath = `/pack/${slugify(input.packSlug)}`;
      }
      break;
    }
    case "footballScope": {
      const cleanScope = slugify(input.scope);
      basePath = cleanScope ? `/futbol/${cleanScope}` : "/futbol";
      break;
    }
    case "match": {
      if (input.slug) {
        basePath = `/partido/${input.slug}`;
      } else {
        const teamsSlug = input.homeTeam && input.awayTeam ? `${slugify(input.homeTeam)}-vs-${slugify(input.awayTeam)}` : "";
        const rawId = String(input.eventId || input.id || "").trim();
        const combined = rawId && teamsSlug && !rawId.includes("vs") ? `${slugify(rawId)}-${teamsSlug}` : teamsSlug || slugify(rawId) || "directo";
        basePath = `/partido/${combined}`;
      }
      break;
    }
    case "game": {
      const canonicalSlug = GAME_ID_TO_SLUG[input.gameId] || slugify(input.gameId);
      basePath = `/juegos/${canonicalSlug}`;
      break;
    }
    case "goalClip": {
      basePath = `/gol/${encodeURIComponent(input.clipId)}`;
      break;
    }
    case "room": {
      const cleanRoom = encodeURIComponent(input.roomId.trim().toLowerCase());
      const q = new URLSearchParams();
      if (input.tvMode) q.set("tv", "1");
      if (input.gameType) q.set("game", input.gameType.trim().toLowerCase());
      const qs = q.toString();
      return qs ? `/${cleanRoom}?${qs}` : `/${cleanRoom}`;
    }
  }
  const roomAttach = opts?.roomId?.trim().toLowerCase();
  if (roomAttach && /^[a-z0-9-_]{2,32}$/.test(roomAttach)) {
    const sep = basePath.includes("?") ? "&" : "?";
    return `${basePath}${sep}room=${encodeURIComponent(roomAttach)}`;
  }
  return basePath;
}
export interface TvPackMapping {
  slug: string;
  topLevel: boolean;
  labelEs: string;
  labelCa: string;
  labelEn: string;
  tvRegion: string;
  tdtCategory: string;
  footballLiveBrand?: string;
  adrarCountryFilter?: string;
}

export interface FootballScopeConfig {
  scope: string;
  labelEs: string;
  labelCa: string;
  labelEn: string;
  dayOffset?: number;
  statusTab?: 'all' | 'live';
  leagueFilter?: string;
  searchQuery?: string;
  futbolTab: 'matches' | 'channels';
}

export type AppRouteTarget =
  | { kind: 'home' }
  | {
      kind: 'system';
      systemType:
        | 'auth-bridge'
        | 'ads'
        | 'design-system'
        | 'admin'
        | 'studio'
        | 'react'
        | 'samsung'
        | 'webos'
        | 'controller'
        | 'cast'
        | 'tv';
      roomId?: string;
      challengeId?: string;
      reactSubRoute?: 'lab' | 'selfcheck';
      pairCode?: string;
      castCode?: string;
    }
  | {
      kind: 'world';
      world:
        | 'cine'
        | 'futbol'
        | 'champions'
        | 'tv'
        | 'juegos'
        | 'youtube'
        | 'clipbox'
        | 'rbtv'
        | 'belix'
        | 'hktw'
        | 'china'
        | 'atresplayer'
        | 'movistardazn'
        | 'music'
        | 'server'
        | 'mas'
        | 'drive'
        | 'elecciones29n';
      cineTab?: 'movies' | 'series';
      cineCategory?: string;
      cineCastellano?: boolean;
      futbolTab?: 'matches' | 'channels';
      musicTrackParam?: string;
      musicQuery?: string;
      serverId?: string;
      eleccionesTab?: 'escrutinio' | 'pactometro';
      roomId?: string;
    }
  | { kind: 'room'; roomId: string; gameType?: string; isTvMode?: boolean }
  | { kind: 'movie'; idOrSlug: string; tmdbId?: number; roomId?: string }
  | {
      kind: 'series';
      idOrSlug: string;
      tmdbId?: number;
      season?: number;
      episode?: number;
      roomId?: string;
    }
  | {
      kind: 'channel';
      channelSlug: string;
      channelIdAlias?: string;
      signalParam?: string;
      trackIndex?: number;
      roomId?: string;
    }
  | { kind: 'pack'; packSlug: string; pack: TvPackMapping; roomId?: string }
  | { kind: 'match'; matchIdOrSlug: string; channelParam?: string; signalParam?: string; trackIndex?: number; roomId?: string }
  | { kind: 'goalClip'; clipId: string; roomId?: string }
  | { kind: 'footballScope'; scope: string; config: FootballScopeConfig; roomId?: string }
  | { kind: 'game'; gameSlug: string; gameId: string; roomId?: string };

export type CanonicalLinkInput =
  | { kind: 'home' }
  | {
      kind: 'world';
      world: string;
      cineTab?: 'movies' | 'series';
      cineCategory?: string;
      futbolTab?: 'matches' | 'channels';
      serverId?: string;
      eleccionesTab?: 'escrutinio' | 'pactometro';
    }
  | { kind: 'movie'; id?: string; tmdbId?: number; title?: string }
  | { kind: 'series'; id?: string; tmdbId?: number; title?: string; season?: number; episode?: number }
  | { kind: 'channel'; id: string; name?: string }
  | { kind: 'pack'; packSlug: string }
  | { kind: 'footballScope'; scope: string }
  | { kind: 'match'; id?: string; eventId?: string; slug?: string; homeTeam?: string; awayTeam?: string }
  | { kind: 'game'; gameId: string }
  | { kind: 'goalClip'; clipId: string }
  | { kind: 'room'; roomId: string; tvMode?: boolean; gameType?: string };

export function resolveConfiguredPublicOrigin(): string {
  return PUBLIC_PRODUCTION_ORIGIN;
}

export function parseTimestampParam(searchOrValue?: string | null): number | null {
  if (!searchOrValue) return null;
  const rawStr = String(searchOrValue).trim();
  if (!rawStr) return null;
  let val = rawStr;
  if (rawStr.includes('?') || rawStr.includes('=')) {
    const clean = rawStr.startsWith('?') ? rawStr.slice(1) : rawStr;
    const params = new URLSearchParams(clean);
    const tParam = params.get('t') || params.get('time') || params.get('start');
    if (!tParam) return null;
    val = tParam.trim();
  }
  if (/^\d+(?:\.\d+)?$/.test(val)) {
    const num = Math.floor(Number(val));
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const hms = val.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    const h = Number(hms[1] || 0);
    const m = Number(hms[2] || 0);
    const s = Number(hms[3] || 0);
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : null;
  }
  return null;
}

export function resolveActiveTvPackSlug(opts: {
  tvRegion?: string;
  tdtCategory?: string;
  adrarCountryFilter?: string;
}): string | null {
  const { tvRegion, tdtCategory, adrarCountryFilter } = opts;
  if (tvRegion === 'adrar_europa') {
    if (adrarCountryFilter && adrarCountryFilter !== 'all') {
      return `adrar-${adrarCountryFilter.toLowerCase()}`;
    }
    return 'adrar';
  }
  if (tvRegion === 'es' && (!tdtCategory || tdtCategory === 'all')) {
    return null;
  }
  for (const mapping of Object.values(TV_PACK_MAPPINGS)) {
    if (mapping.tvRegion === tvRegion && mapping.tdtCategory === tdtCategory) {
      return mapping.slug;
    }
  }
  return null;
}

export function buildCanonicalShareUrl(
  input: CanonicalLinkInput,
  opts?: {
    roomId?: string;
    tSec?: number;
    origin?: string;
    channelId?: string;
    channel?: string;
    signal?: string;
    trackIndex?: number;
  }
): string {
  const baseOrigin = (opts?.origin || resolveConfiguredPublicOrigin()).replace(/\/+$/, '');
  const routePath = buildCanonicalRoute(input, { roomId: opts?.roomId });
  const url = new URL(routePath, `${baseOrigin}/`);
  const ch = opts?.channelId?.trim() || opts?.channel?.trim();
  if (ch) url.searchParams.set('channel', ch);
  if (opts?.signal?.trim()) url.searchParams.set('signal', opts.signal.trim());
  if (typeof opts?.trackIndex === 'number' && Number.isFinite(opts.trackIndex)) {
    url.searchParams.set('track', String(opts.trackIndex));
  }
  if (typeof opts?.tSec === 'number' && Number.isFinite(opts.tSec) && opts.tSec > 0) {
    url.searchParams.set('t', String(Math.floor(opts.tSec)));
  }
  return url.toString();
}

export function isDedicatedAppPath(pathname: string): boolean {
  const parsed = parseAppRoute(pathname);
  return parsed.kind !== "home" && parsed.kind !== "room";
}

