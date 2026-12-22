/**
 * @module stadiumGeoAtlas
 * @description Real-world geographic atlas mapping football clubs, leagues, and
 * countries to stadium coordinates for the 3D Football Globe radar.
 */

export type StadiumRegion = 'spain' | 'europe' | 'americas' | 'world';

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface OriginHub extends GeoCoord {
  label: string;
}

export interface StadiumGeoPoint extends GeoCoord {
  stadium: string;
  city: string;
  country: string;
  region: StadiumRegion;
  capacity?: number;
  utcOffsetHours?: number;
}

export interface ResolvedMatchStadium extends StadiumGeoPoint {
  precision: 'stadium' | 'country' | 'league' | 'global';
}

interface ClubStadiumEntry {
  aliases: readonly string[];
  point: StadiumGeoPoint;
}

interface CentroidEntry {
  aliases: readonly string[];
  point: Omit<StadiumGeoPoint, 'stadium'> & { stadium: string };
}

export const DEFAULT_ORIGIN_HUB: OriginHub = {
  lat: 40.4168,
  lng: -3.7038,
  label: 'Madrid',
};

const CLUB_STADIUMS: readonly ClubStadiumEntry[] = [
  // Spain
  { aliases: ['real madrid', 'r madrid', 'madrid cf'], point: { lat: 40.45305, lng: -3.68834, stadium: 'Santiago Bernabéu', city: 'Madrid', country: 'Spain', region: 'spain', capacity: 81044, utcOffsetHours: 1 } },
  { aliases: ['fc barcelona', 'barcelona', 'barca'], point: { lat: 41.3649, lng: 2.1556, stadium: 'Spotify Camp Nou', city: 'Barcelona', country: 'Spain', region: 'spain', capacity: 99354, utcOffsetHours: 1 } },
  { aliases: ['atletico madrid', 'atletico de madrid', 'atl madrid', 'atleti'], point: { lat: 40.4362, lng: -3.5995, stadium: 'Riyadh Air Metropolitano', city: 'Madrid', country: 'Spain', region: 'spain', capacity: 70460, utcOffsetHours: 1 } },
  { aliases: ['sevilla fc', 'sevilla'], point: { lat: 37.38406, lng: -5.97069, stadium: 'Ramón Sánchez-Pizjuán', city: 'Sevilla', country: 'Spain', region: 'spain', capacity: 43883, utcOffsetHours: 1 } },
  { aliases: ['real betis', 'betis'], point: { lat: 37.3565, lng: -5.9817, stadium: 'Benito Villamarín', city: 'Sevilla', country: 'Spain', region: 'spain', capacity: 60721, utcOffsetHours: 1 } },
  { aliases: ['athletic club', 'athletic bilbao', 'ath bilbao'], point: { lat: 43.2641, lng: -2.9494, stadium: 'San Mamés', city: 'Bilbao', country: 'Spain', region: 'spain', capacity: 53289, utcOffsetHours: 1 } },
  { aliases: ['real sociedad', 'r sociedad'], point: { lat: 43.3014, lng: -1.9736, stadium: 'Reale Arena', city: 'San Sebastián', country: 'Spain', region: 'spain', capacity: 39313, utcOffsetHours: 1 } },
  { aliases: ['valencia cf', 'valencia'], point: { lat: 39.4746, lng: -0.3583, stadium: 'Mestalla', city: 'Valencia', country: 'Spain', region: 'spain', capacity: 49430, utcOffsetHours: 1 } },
  { aliases: ['villarreal cf', 'villarreal'], point: { lat: 39.9441, lng: -0.1035, stadium: 'Estadio de la Cerámica', city: 'Villarreal', country: 'Spain', region: 'spain', capacity: 23008, utcOffsetHours: 1 } },
  { aliases: ['celta vigo', 'celta de vigo', 'rc celta', 'celta'], point: { lat: 42.2119, lng: -8.7397, stadium: 'Abanca-Balaídos', city: 'Vigo', country: 'Spain', region: 'spain', capacity: 24870, utcOffsetHours: 1 } },
  { aliases: ['girona fc', 'girona'], point: { lat: 41.9613, lng: 2.8286, stadium: 'Montilivi', city: 'Girona', country: 'Spain', region: 'spain', capacity: 14624, utcOffsetHours: 1 } },
  { aliases: ['rcd espanyol', 'espanyol'], point: { lat: 41.3479, lng: 2.0757, stadium: 'RCDE Stadium', city: 'Cornellà de Llobregat', country: 'Spain', region: 'spain', capacity: 40000, utcOffsetHours: 1 } },
  { aliases: ['osasuna', 'ca osasuna'], point: { lat: 42.7967, lng: -1.6371, stadium: 'El Sadar', city: 'Pamplona', country: 'Spain', region: 'spain', capacity: 23576, utcOffsetHours: 1 } },
  { aliases: ['mallorca', 'rcd mallorca'], point: { lat: 39.59, lng: 2.6301, stadium: 'Estadi Mallorca Son Moix', city: 'Palma', country: 'Spain', region: 'spain', capacity: 23142, utcOffsetHours: 1 } },
  { aliases: ['rayo vallecano', 'rayo'], point: { lat: 40.3919, lng: -3.6589, stadium: 'Estadio de Vallecas', city: 'Madrid', country: 'Spain', region: 'spain', capacity: 14708, utcOffsetHours: 1 } },
  { aliases: ['getafe cf', 'getafe'], point: { lat: 40.3256, lng: -3.7149, stadium: 'Coliseum', city: 'Getafe', country: 'Spain', region: 'spain', capacity: 16500, utcOffsetHours: 1 } },
  { aliases: ['alaves', 'deportivo alaves'], point: { lat: 42.8371, lng: -2.688, stadium: 'Mendizorrotza', city: 'Vitoria-Gasteiz', country: 'Spain', region: 'spain', capacity: 19840, utcOffsetHours: 1 } },
  { aliases: ['las palmas', 'ud las palmas'], point: { lat: 28.1004, lng: -15.4567, stadium: 'Estadio Gran Canaria', city: 'Las Palmas', country: 'Spain', region: 'spain', capacity: 32392, utcOffsetHours: 0 } },
  { aliases: ['leganes', 'cd leganes'], point: { lat: 40.3404, lng: -3.7607, stadium: 'Butarque', city: 'Leganés', country: 'Spain', region: 'spain', capacity: 13089, utcOffsetHours: 1 } },
  { aliases: ['real valladolid', 'valladolid'], point: { lat: 41.6445, lng: -4.7613, stadium: 'José Zorrilla', city: 'Valladolid', country: 'Spain', region: 'spain', capacity: 27618, utcOffsetHours: 1 } },
  { aliases: ['deportivo la coruna', 'deportivo', 'rc deportivo'], point: { lat: 43.3687, lng: -8.4175, stadium: 'Abanca-Riazor', city: 'A Coruña', country: 'Spain', region: 'spain', capacity: 32660, utcOffsetHours: 1 } },
  { aliases: ['real zaragoza', 'zaragoza'], point: { lat: 41.6366, lng: -0.9018, stadium: 'La Romareda', city: 'Zaragoza', country: 'Spain', region: 'spain', capacity: 33608, utcOffsetHours: 1 } },
  { aliases: ['sporting gijon', 'sporting de gijon'], point: { lat: 43.5361, lng: -5.6373, stadium: 'El Molinón', city: 'Gijón', country: 'Spain', region: 'spain', capacity: 29371, utcOffsetHours: 1 } },
  { aliases: ['real oviedo', 'oviedo'], point: { lat: 43.3608, lng: -5.8702, stadium: 'Carlos Tartiere', city: 'Oviedo', country: 'Spain', region: 'spain', capacity: 30500, utcOffsetHours: 1 } },
  { aliases: ['granada cf', 'granada'], point: { lat: 37.1529, lng: -3.5957, stadium: 'Nuevo Los Cármenes', city: 'Granada', country: 'Spain', region: 'spain', capacity: 19189, utcOffsetHours: 1 } },
  { aliases: ['cadiz cf', 'cadiz'], point: { lat: 36.5027, lng: -6.273, stadium: 'Nuevo Mirandilla', city: 'Cádiz', country: 'Spain', region: 'spain', capacity: 20724, utcOffsetHours: 1 } },
  { aliases: ['elche cf', 'elche'], point: { lat: 38.2669, lng: -0.6632, stadium: 'Martínez Valero', city: 'Elche', country: 'Spain', region: 'spain', capacity: 31388, utcOffsetHours: 1 } },
  { aliases: ['levante ud', 'levante'], point: { lat: 39.4947, lng: -0.3642, stadium: 'Ciutat de València', city: 'Valencia', country: 'Spain', region: 'spain', capacity: 26354, utcOffsetHours: 1 } },
  { aliases: ['ud almeria', 'almeria'], point: { lat: 36.84, lng: -2.4353, stadium: 'Power Horse Stadium', city: 'Almería', country: 'Spain', region: 'spain', capacity: 18331, utcOffsetHours: 1 } },
  { aliases: ['malaga cf', 'malaga'], point: { lat: 36.7336, lng: -4.4264, stadium: 'La Rosaleda', city: 'Málaga', country: 'Spain', region: 'spain', capacity: 30044, utcOffsetHours: 1 } },
  { aliases: ['racing santander', 'racing de santander'], point: { lat: 43.4763, lng: -3.7932, stadium: 'El Sardinero', city: 'Santander', country: 'Spain', region: 'spain', capacity: 22222, utcOffsetHours: 1 } },

  // England / UK
  { aliases: ['arsenal'], point: { lat: 51.5549, lng: -0.1084, stadium: 'Emirates Stadium', city: 'London', country: 'England', region: 'europe', capacity: 60704, utcOffsetHours: 0 } },
  { aliases: ['chelsea'], point: { lat: 51.4817, lng: -0.1909, stadium: 'Stamford Bridge', city: 'London', country: 'England', region: 'europe', capacity: 40343, utcOffsetHours: 0 } },
  { aliases: ['tottenham hotspur', 'tottenham', 'spurs'], point: { lat: 51.6042, lng: -0.0662, stadium: 'Tottenham Hotspur Stadium', city: 'London', country: 'England', region: 'europe', capacity: 62850, utcOffsetHours: 0 } },
  { aliases: ['west ham united', 'west ham'], point: { lat: 51.5387, lng: -0.0166, stadium: 'London Stadium', city: 'London', country: 'England', region: 'europe', capacity: 62500, utcOffsetHours: 0 } },
  { aliases: ['crystal palace'], point: { lat: 51.3983, lng: -0.0855, stadium: 'Selhurst Park', city: 'London', country: 'England', region: 'europe', capacity: 25486, utcOffsetHours: 0 } },
  { aliases: ['fulham'], point: { lat: 51.4749, lng: -0.2217, stadium: 'Craven Cottage', city: 'London', country: 'England', region: 'europe', capacity: 24500, utcOffsetHours: 0 } },
  { aliases: ['brentford'], point: { lat: 51.4907, lng: -0.2886, stadium: 'Gtech Community Stadium', city: 'London', country: 'England', region: 'europe', capacity: 17250, utcOffsetHours: 0 } },
  { aliases: ['manchester city', 'man city'], point: { lat: 53.4831, lng: -2.2004, stadium: 'Etihad Stadium', city: 'Manchester', country: 'England', region: 'europe', capacity: 53400, utcOffsetHours: 0 } },
  { aliases: ['manchester united', 'man united', 'man utd'], point: { lat: 53.4631, lng: -2.2913, stadium: 'Old Trafford', city: 'Manchester', country: 'England', region: 'europe', capacity: 74310, utcOffsetHours: 0 } },
  { aliases: ['liverpool'], point: { lat: 53.4308, lng: -2.9608, stadium: 'Anfield', city: 'Liverpool', country: 'England', region: 'europe', capacity: 61276, utcOffsetHours: 0 } },
  { aliases: ['everton'], point: { lat: 53.4388, lng: -2.9663, stadium: 'Goodison Park', city: 'Liverpool', country: 'England', region: 'europe', capacity: 39414, utcOffsetHours: 0 } },
  { aliases: ['newcastle united', 'newcastle'], point: { lat: 54.9756, lng: -1.6217, stadium: "St James' Park", city: 'Newcastle', country: 'England', region: 'europe', capacity: 52305, utcOffsetHours: 0 } },
  { aliases: ['aston villa'], point: { lat: 52.5091, lng: -1.8848, stadium: 'Villa Park', city: 'Birmingham', country: 'England', region: 'europe', capacity: 42657, utcOffsetHours: 0 } },
  { aliases: ['brighton & hove albion', 'brighton'], point: { lat: 50.8618, lng: -0.0833, stadium: 'Amex Stadium', city: 'Brighton', country: 'England', region: 'europe', capacity: 31876, utcOffsetHours: 0 } },
  { aliases: ['nottingham forest'], point: { lat: 52.94, lng: -1.1328, stadium: 'City Ground', city: 'Nottingham', country: 'England', region: 'europe', capacity: 30445, utcOffsetHours: 0 } },
  { aliases: ['wolverhampton wanderers', 'wolves', 'wolverhampton'], point: { lat: 52.5902, lng: -2.1304, stadium: 'Molineux Stadium', city: 'Wolverhampton', country: 'England', region: 'europe', capacity: 31750, utcOffsetHours: 0 } },
  { aliases: ['bournemouth', 'afc bournemouth'], point: { lat: 50.7352, lng: -1.8383, stadium: 'Vitality Stadium', city: 'Bournemouth', country: 'England', region: 'europe', capacity: 11307, utcOffsetHours: 0 } },
  { aliases: ['leicester city', 'leicester'], point: { lat: 52.6204, lng: -1.1422, stadium: 'King Power Stadium', city: 'Leicester', country: 'England', region: 'europe', capacity: 32262, utcOffsetHours: 0 } },
  { aliases: ['leeds united', 'leeds'], point: { lat: 53.7778, lng: -1.5721, stadium: 'Elland Road', city: 'Leeds', country: 'England', region: 'europe', capacity: 37608, utcOffsetHours: 0 } },
  { aliases: ['southampton'], point: { lat: 50.9058, lng: -1.391, stadium: "St Mary's Stadium", city: 'Southampton', country: 'England', region: 'europe', capacity: 32384, utcOffsetHours: 0 } },
  { aliases: ['celtic'], point: { lat: 55.8497, lng: -4.2055, stadium: 'Celtic Park', city: 'Glasgow', country: 'Scotland', region: 'europe', capacity: 60411, utcOffsetHours: 0 } },
  { aliases: ['rangers'], point: { lat: 55.8531, lng: -4.3092, stadium: 'Ibrox Stadium', city: 'Glasgow', country: 'Scotland', region: 'europe', capacity: 50817, utcOffsetHours: 0 } },

  // Italy
  { aliases: ['inter milan', 'internazionale', 'fc inter', 'inter'], point: { lat: 45.4781, lng: 9.124, stadium: 'San Siro (Giuseppe Meazza)', city: 'Milano', country: 'Italy', region: 'europe', capacity: 75817, utcOffsetHours: 1 } },
  { aliases: ['ac milan', 'milan'], point: { lat: 45.4781, lng: 9.124, stadium: 'San Siro', city: 'Milano', country: 'Italy', region: 'europe', capacity: 75817, utcOffsetHours: 1 } },
  { aliases: ['juventus'], point: { lat: 45.1096, lng: 7.6413, stadium: 'Allianz Stadium', city: 'Torino', country: 'Italy', region: 'europe', capacity: 41507, utcOffsetHours: 1 } },
  { aliases: ['torino'], point: { lat: 45.0418, lng: 7.65, stadium: 'Stadio Olimpico Grande Torino', city: 'Torino', country: 'Italy', region: 'europe', capacity: 28177, utcOffsetHours: 1 } },
  { aliases: ['ssc napoli', 'napoli'], point: { lat: 40.828, lng: 14.193, stadium: 'Diego Armando Maradona', city: 'Napoli', country: 'Italy', region: 'europe', capacity: 54726, utcOffsetHours: 1 } },
  { aliases: ['as roma', 'roma'], point: { lat: 41.9341, lng: 12.4547, stadium: 'Stadio Olimpico', city: 'Roma', country: 'Italy', region: 'europe', capacity: 70634, utcOffsetHours: 1 } },
  { aliases: ['ss lazio', 'lazio'], point: { lat: 41.9341, lng: 12.4547, stadium: 'Stadio Olimpico', city: 'Roma', country: 'Italy', region: 'europe', capacity: 70634, utcOffsetHours: 1 } },
  { aliases: ['atalanta'], point: { lat: 45.7091, lng: 9.6808, stadium: 'Gewiss Stadium', city: 'Bergamo', country: 'Italy', region: 'europe', capacity: 24950, utcOffsetHours: 1 } },
  { aliases: ['fiorentina', 'acf fiorentina'], point: { lat: 43.7808, lng: 11.2824, stadium: 'Artemio Franchi', city: 'Firenze', country: 'Italy', region: 'europe', capacity: 43147, utcOffsetHours: 1 } },
  { aliases: ['bologna'], point: { lat: 44.4923, lng: 11.3099, stadium: "Renato Dall'Ara", city: 'Bologna', country: 'Italy', region: 'europe', capacity: 38279, utcOffsetHours: 1 } },

  // Germany
  { aliases: ['bayern munich', 'fc bayern', 'bayern munchen', 'bayern'], point: { lat: 48.2188, lng: 11.6247, stadium: 'Allianz Arena', city: 'München', country: 'Germany', region: 'europe', capacity: 75024, utcOffsetHours: 1 } },
  { aliases: ['borussia dortmund', 'dortmund', 'bvb'], point: { lat: 51.4926, lng: 7.4519, stadium: 'Signal Iduna Park', city: 'Dortmund', country: 'Germany', region: 'europe', capacity: 81365, utcOffsetHours: 1 } },
  { aliases: ['bayer leverkusen', 'leverkusen'], point: { lat: 51.0382, lng: 7.0022, stadium: 'BayArena', city: 'Leverkusen', country: 'Germany', region: 'europe', capacity: 30210, utcOffsetHours: 1 } },
  { aliases: ['rb leipzig', 'leipzig'], point: { lat: 51.3458, lng: 12.3482, stadium: 'Red Bull Arena', city: 'Leipzig', country: 'Germany', region: 'europe', capacity: 47069, utcOffsetHours: 1 } },
  { aliases: ['eintracht frankfurt', 'frankfurt'], point: { lat: 50.0686, lng: 8.6455, stadium: 'Deutsche Bank Park', city: 'Frankfurt', country: 'Germany', region: 'europe', capacity: 58000, utcOffsetHours: 1 } },
  { aliases: ['vfb stuttgart', 'stuttgart'], point: { lat: 48.7923, lng: 9.232, stadium: 'MHPArena', city: 'Stuttgart', country: 'Germany', region: 'europe', capacity: 60058, utcOffsetHours: 1 } },
  { aliases: ['wolfsburg', 'vfl wolfsburg'], point: { lat: 52.4326, lng: 10.8039, stadium: 'Volkswagen Arena', city: 'Wolfsburg', country: 'Germany', region: 'europe', capacity: 30000, utcOffsetHours: 1 } },
  { aliases: ['borussia monchengladbach', 'monchengladbach', 'gladbach'], point: { lat: 51.1746, lng: 6.3855, stadium: 'Borussia-Park', city: 'Mönchengladbach', country: 'Germany', region: 'europe', capacity: 54042, utcOffsetHours: 1 } },
  { aliases: ['werder bremen', 'bremen'], point: { lat: 53.0664, lng: 8.8376, stadium: 'Weserstadion', city: 'Bremen', country: 'Germany', region: 'europe', capacity: 42100, utcOffsetHours: 1 } },
  { aliases: ['freiburg', 'sc freiburg'], point: { lat: 48.0211, lng: 7.8299, stadium: 'Europa-Park Stadion', city: 'Freiburg', country: 'Germany', region: 'europe', capacity: 34700, utcOffsetHours: 1 } },

  // France
  { aliases: ['paris saint-germain', 'paris saint germain', 'psg'], point: { lat: 48.8414, lng: 2.253, stadium: 'Parc des Princes', city: 'Paris', country: 'France', region: 'europe', capacity: 47929, utcOffsetHours: 1 } },
  { aliases: ['olympique marseille', 'marseille', 'om'], point: { lat: 43.2698, lng: 5.3959, stadium: 'Orange Vélodrome', city: 'Marseille', country: 'France', region: 'europe', capacity: 67394, utcOffsetHours: 1 } },
  { aliases: ['olympique lyonnais', 'lyon', 'ol'], point: { lat: 45.7653, lng: 4.9821, stadium: 'Groupama Stadium', city: 'Lyon', country: 'France', region: 'europe', capacity: 59186, utcOffsetHours: 1 } },
  { aliases: ['as monaco', 'monaco'], point: { lat: 43.7276, lng: 7.4157, stadium: 'Stade Louis-II', city: 'Monaco', country: 'France', region: 'europe', capacity: 16360, utcOffsetHours: 1 } },
  { aliases: ['lille', 'losc lille', 'losc'], point: { lat: 50.612, lng: 3.1305, stadium: 'Stade Pierre-Mauroy', city: 'Lille', country: 'France', region: 'europe', capacity: 50186, utcOffsetHours: 1 } },
  { aliases: ['nice', 'ogc nice'], point: { lat: 43.7051, lng: 7.1926, stadium: 'Allianz Riviera', city: 'Nice', country: 'France', region: 'europe', capacity: 36178, utcOffsetHours: 1 } },
  { aliases: ['rennes', 'stade rennais'], point: { lat: 48.1074, lng: -1.7128, stadium: 'Roazhon Park', city: 'Rennes', country: 'France', region: 'europe', capacity: 29778, utcOffsetHours: 1 } },
  { aliases: ['lens', 'rc lens'], point: { lat: 50.4328, lng: 2.815, stadium: 'Stade Bollaert-Delelis', city: 'Lens', country: 'France', region: 'europe', capacity: 38223, utcOffsetHours: 1 } },
  { aliases: ['brest', 'stade brestois'], point: { lat: 48.4029, lng: -4.4616, stadium: 'Stade Francis-Le Blé', city: 'Brest', country: 'France', region: 'europe', capacity: 15220, utcOffsetHours: 1 } },

  // Portugal, Netherlands, Belgium, Turkey, Greece
  { aliases: ['benfica', 'sl benfica'], point: { lat: 38.7527, lng: -9.1847, stadium: 'Estádio da Luz', city: 'Lisboa', country: 'Portugal', region: 'europe', capacity: 64642, utcOffsetHours: 0 } },
  { aliases: ['sporting cp', 'sporting lisbon', 'sporting lisboa', 'sporting clube'], point: { lat: 38.7612, lng: -9.1608, stadium: 'Estádio José Alvalade', city: 'Lisboa', country: 'Portugal', region: 'europe', capacity: 50095, utcOffsetHours: 0 } },
  { aliases: ['fc porto', 'porto'], point: { lat: 41.1618, lng: -8.5836, stadium: 'Estádio do Dragão', city: 'Porto', country: 'Portugal', region: 'europe', capacity: 50033, utcOffsetHours: 0 } },
  { aliases: ['braga', 'sc braga'], point: { lat: 41.5624, lng: -8.431, stadium: 'Estádio Municipal de Braga', city: 'Braga', country: 'Portugal', region: 'europe', capacity: 30286, utcOffsetHours: 0 } },
  { aliases: ['ajax', 'afc ajax'], point: { lat: 52.3144, lng: 4.9414, stadium: 'Johan Cruijff ArenA', city: 'Amsterdam', country: 'Netherlands', region: 'europe', capacity: 55865, utcOffsetHours: 1 } },
  { aliases: ['psv eindhoven', 'psv'], point: { lat: 51.4417, lng: 5.4675, stadium: 'Philips Stadion', city: 'Eindhoven', country: 'Netherlands', region: 'europe', capacity: 35000, utcOffsetHours: 1 } },
  { aliases: ['feyenoord'], point: { lat: 51.8939, lng: 4.5231, stadium: 'De Kuip', city: 'Rotterdam', country: 'Netherlands', region: 'europe', capacity: 47500, utcOffsetHours: 1 } },
  { aliases: ['club brugge', 'brugge'], point: { lat: 51.1933, lng: 3.1806, stadium: 'Jan Breydel Stadium', city: 'Bruges', country: 'Belgium', region: 'europe', capacity: 29062, utcOffsetHours: 1 } },
  { aliases: ['anderlecht', 'rsc anderlecht'], point: { lat: 50.8342, lng: 4.2981, stadium: 'Lotto Park', city: 'Brussels', country: 'Belgium', region: 'europe', capacity: 21500, utcOffsetHours: 1 } },
  { aliases: ['galatasaray'], point: { lat: 41.1034, lng: 28.9912, stadium: 'RAMS Park', city: 'Istanbul', country: 'Turkey', region: 'europe', capacity: 52280, utcOffsetHours: 3 } },
  { aliases: ['fenerbahce'], point: { lat: 40.9877, lng: 29.0369, stadium: 'Ülker Stadium', city: 'Istanbul', country: 'Turkey', region: 'europe', capacity: 47834, utcOffsetHours: 3 } },
  { aliases: ['besiktas'], point: { lat: 41.0392, lng: 28.9945, stadium: 'Tüpraş Stadium', city: 'Istanbul', country: 'Turkey', region: 'europe', capacity: 42590, utcOffsetHours: 3 } },
  { aliases: ['olympiacos', 'olympiakos'], point: { lat: 37.9464, lng: 23.6644, stadium: 'Karaiskakis Stadium', city: 'Piraeus', country: 'Greece', region: 'europe', capacity: 33334, utcOffsetHours: 2 } },
  { aliases: ['panathinaikos'], point: { lat: 38.0362, lng: 23.7876, stadium: 'OAKA Stadium', city: 'Athens', country: 'Greece', region: 'europe', capacity: 69618, utcOffsetHours: 2 } },

  // Americas
  { aliases: ['boca juniors', 'boca'], point: { lat: -34.6356, lng: -58.3648, stadium: 'La Bombonera', city: 'Buenos Aires', country: 'Argentina', region: 'americas', capacity: 54000, utcOffsetHours: -3 } },
  { aliases: ['river plate', 'river'], point: { lat: -34.5453, lng: -58.4498, stadium: 'Mâs Monumental', city: 'Buenos Aires', country: 'Argentina', region: 'americas', capacity: 84567, utcOffsetHours: -3 } },
  { aliases: ['racing club', 'racing avellaneda'], point: { lat: -34.6675, lng: -58.3686, stadium: 'El Cilindro', city: 'Avellaneda', country: 'Argentina', region: 'americas', capacity: 55000, utcOffsetHours: -3 } },
  { aliases: ['independiente'], point: { lat: -34.6703, lng: -58.3711, stadium: 'Libertadores de América', city: 'Avellaneda', country: 'Argentina', region: 'americas', capacity: 42069, utcOffsetHours: -3 } },
  { aliases: ['san lorenzo'], point: { lat: -34.652, lng: -58.44, stadium: 'Nuevo Gasómetro', city: 'Buenos Aires', country: 'Argentina', region: 'americas', capacity: 47964, utcOffsetHours: -3 } },
  { aliases: ['flamengo'], point: { lat: -22.9122, lng: -43.2302, stadium: 'Maracanã', city: 'Rio de Janeiro', country: 'Brazil', region: 'americas', capacity: 78838, utcOffsetHours: -3 } },
  { aliases: ['fluminense'], point: { lat: -22.9122, lng: -43.2302, stadium: 'Maracanã', city: 'Rio de Janeiro', country: 'Brazil', region: 'americas', capacity: 78838, utcOffsetHours: -3 } },
  { aliases: ['botafogo'], point: { lat: -22.8932, lng: -43.2923, stadium: 'Nilton Santos', city: 'Rio de Janeiro', country: 'Brazil', region: 'americas', capacity: 44661, utcOffsetHours: -3 } },
  { aliases: ['palmeiras'], point: { lat: -23.5275, lng: -46.6785, stadium: 'Allianz Parque', city: 'São Paulo', country: 'Brazil', region: 'americas', capacity: 43713, utcOffsetHours: -3 } },
  { aliases: ['corinthians'], point: { lat: -23.5453, lng: -46.4742, stadium: 'Neo Química Arena', city: 'São Paulo', country: 'Brazil', region: 'americas', capacity: 49205, utcOffsetHours: -3 } },
  { aliases: ['sao paulo'], point: { lat: -23.6001, lng: -46.7201, stadium: 'Morumbis', city: 'São Paulo', country: 'Brazil', region: 'americas', capacity: 66795, utcOffsetHours: -3 } },
  { aliases: ['santos'], point: { lat: -23.9511, lng: -46.339, stadium: 'Vila Belmiro', city: 'Santos', country: 'Brazil', region: 'americas', capacity: 16068, utcOffsetHours: -3 } },
  { aliases: ['gremio'], point: { lat: -29.974, lng: -51.1949, stadium: 'Arena do Grêmio', city: 'Porto Alegre', country: 'Brazil', region: 'americas', capacity: 55662, utcOffsetHours: -3 } },
  { aliases: ['atletico mineiro'], point: { lat: -19.9301, lng: -44.0139, stadium: 'Arena MRV', city: 'Belo Horizonte', country: 'Brazil', region: 'americas', capacity: 44892, utcOffsetHours: -3 } },
  { aliases: ['club america', 'cf america'], point: { lat: 19.3029, lng: -99.1505, stadium: 'Estadio Azteca', city: 'Ciudad de México', country: 'Mexico', region: 'americas', capacity: 83264, utcOffsetHours: -6 } },
  { aliases: ['cruz azul'], point: { lat: 19.3834, lng: -99.1782, stadium: 'Estadio Ciudad de los Deportes', city: 'Ciudad de México', country: 'Mexico', region: 'americas', capacity: 36681, utcOffsetHours: -6 } },
  { aliases: ['chivas', 'guadalajara'], point: { lat: 20.6817, lng: -103.4628, stadium: 'Estadio Akron', city: 'Zapopan', country: 'Mexico', region: 'americas', capacity: 49850, utcOffsetHours: -6 } },
  { aliases: ['tigres uanl', 'tigres'], point: { lat: 25.7226, lng: -100.3121, stadium: 'Estadio Universitario', city: 'Monterrey', country: 'Mexico', region: 'americas', capacity: 41886, utcOffsetHours: -6 } },
  { aliases: ['monterrey', 'rayados'], point: { lat: 25.6691, lng: -100.2446, stadium: 'Estadio BBVA', city: 'Monterrey', country: 'Mexico', region: 'americas', capacity: 53500, utcOffsetHours: -6 } },
  { aliases: ['inter miami'], point: { lat: 26.193, lng: -80.161, stadium: 'Chase Stadium', city: 'Fort Lauderdale', country: 'USA', region: 'americas', capacity: 21550, utcOffsetHours: -5 } },
  { aliases: ['la galaxy', 'los angeles galaxy'], point: { lat: 33.8644, lng: -118.2611, stadium: 'Dignity Health Sports Park', city: 'Los Angeles', country: 'USA', region: 'americas', capacity: 27000, utcOffsetHours: -8 } },
  { aliases: ['lafc', 'los angeles fc'], point: { lat: 34.0129, lng: -118.284, stadium: 'BMO Stadium', city: 'Los Angeles', country: 'USA', region: 'americas', capacity: 22000, utcOffsetHours: -8 } },
  { aliases: ['penarol'], point: { lat: -34.7966, lng: -56.0672, stadium: 'Campeón del Siglo', city: 'Montevideo', country: 'Uruguay', region: 'americas', capacity: 40700, utcOffsetHours: -3 } },
  { aliases: ['nacional montevideo', 'club nacional'], point: { lat: -34.8842, lng: -56.1588, stadium: 'Gran Parque Central', city: 'Montevideo', country: 'Uruguay', region: 'americas', capacity: 34000, utcOffsetHours: -3 } },
  { aliases: ['colo-colo', 'colo colo'], point: { lat: -33.5064, lng: -70.6056, stadium: 'Estadio Monumental', city: 'Santiago', country: 'Chile', region: 'americas', capacity: 43667, utcOffsetHours: -3 } },
  { aliases: ['atletico nacional'], point: { lat: 6.2569, lng: -75.5902, stadium: 'Atanasio Girardot', city: 'Medellín', country: 'Colombia', region: 'americas', capacity: 44826, utcOffsetHours: -5 } },

  // Middle East / Africa / Asia
  { aliases: ['al nassr', 'al-nassr'], point: { lat: 24.7294, lng: 46.6238, stadium: 'Al-Awwal Park', city: 'Riyadh', country: 'Saudi Arabia', region: 'world', capacity: 25000, utcOffsetHours: 3 } },
  { aliases: ['al hilal', 'al-hilal'], point: { lat: 24.7286, lng: 46.6231, stadium: 'Kingdom Arena', city: 'Riyadh', country: 'Saudi Arabia', region: 'world', capacity: 26000, utcOffsetHours: 3 } },
  { aliases: ['al ittihad', 'al-ittihad'], point: { lat: 21.7631, lng: 39.1642, stadium: 'King Abdullah Sports City', city: 'Jeddah', country: 'Saudi Arabia', region: 'world', capacity: 62345, utcOffsetHours: 3 } },
  { aliases: ['al ahly', 'al-ahly'], point: { lat: 30.0692, lng: 31.3122, stadium: 'Cairo International Stadium', city: 'Cairo', country: 'Egypt', region: 'world', capacity: 75000, utcOffsetHours: 2 } },
  { aliases: ['raja casablanca', 'wydad'], point: { lat: 33.5829, lng: -7.6469, stadium: 'Stade Mohammed V', city: 'Casablanca', country: 'Morocco', region: 'world', capacity: 45891, utcOffsetHours: 1 } },
];

const COUNTRY_CENTROIDS: readonly CentroidEntry[] = [
  { aliases: ['spain', 'espana', 'espanha', 'laliga', 'la liga', 'segunda division', 'copa del rey'], point: { lat: 40.4168, lng: -3.7038, stadium: 'Estadio Nacional', city: 'Madrid', country: 'Spain', region: 'spain', utcOffsetHours: 1 } },
  { aliases: ['england', 'inglaterra', 'premier league', 'efl', 'championship', 'fa cup', 'carabao'], point: { lat: 51.556, lng: -0.2795, stadium: 'Wembley Stadium', city: 'London', country: 'England', region: 'europe', utcOffsetHours: 0 } },
  { aliases: ['scotland', 'escocia', 'premiership'], point: { lat: 55.8258, lng: -4.252, stadium: 'Hampden Park', city: 'Glasgow', country: 'Scotland', region: 'europe', utcOffsetHours: 0 } },
  { aliases: ['italy', 'italia', 'serie a', 'serie b', 'coppa italia'], point: { lat: 41.9028, lng: 12.4964, stadium: 'Stadio Olimpico', city: 'Roma', country: 'Italy', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['germany', 'alemania', 'bundesliga', 'dfb'], point: { lat: 52.5147, lng: 13.2395, stadium: 'Olympiastadion', city: 'Berlin', country: 'Germany', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['france', 'francia', 'ligue 1', 'ligue 2', 'coupe de france'], point: { lat: 48.9245, lng: 2.3602, stadium: 'Stade de France', city: 'Paris', country: 'France', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['portugal', 'primeira liga', 'liga portugal'], point: { lat: 38.7223, lng: -9.1393, stadium: 'Estádio Nacional', city: 'Lisboa', country: 'Portugal', region: 'europe', utcOffsetHours: 0 } },
  { aliases: ['netherlands', 'holanda', 'paises bajos', 'eredivisie'], point: { lat: 52.3676, lng: 4.9041, stadium: 'Johan Cruijff ArenA', city: 'Amsterdam', country: 'Netherlands', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['belgium', 'belgica', 'pro league', 'jupiler'], point: { lat: 50.8958, lng: 4.3342, stadium: 'King Baudouin Stadium', city: 'Brussels', country: 'Belgium', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['turkey', 'turquia', 'super lig'], point: { lat: 41.0082, lng: 28.9784, stadium: 'Atatürk Olympic Stadium', city: 'Istanbul', country: 'Turkey', region: 'europe', utcOffsetHours: 3 } },
  { aliases: ['greece', 'grecia', 'super league greece'], point: { lat: 37.9838, lng: 23.7275, stadium: 'OAKA Stadium', city: 'Athens', country: 'Greece', region: 'europe', utcOffsetHours: 2 } },
  { aliases: ['switzerland', 'suiza', 'swiss'], point: { lat: 46.9632, lng: 7.4648, stadium: 'Wankdorf Stadium', city: 'Bern', country: 'Switzerland', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['austria', 'bundesliga austria'], point: { lat: 48.2072, lng: 16.4209, stadium: 'Ernst-Happel-Stadion', city: 'Vienna', country: 'Austria', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['poland', 'polonia', 'ekstraklasa'], point: { lat: 52.2395, lng: 21.0458, stadium: 'PGE Narodowy', city: 'Warsaw', country: 'Poland', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['ukraine', 'ucrania'], point: { lat: 50.4334, lng: 30.5219, stadium: 'NSC Olimpiyskiy', city: 'Kyiv', country: 'Ukraine', region: 'europe', utcOffsetHours: 2 } },
  { aliases: ['czech', 'chequia'], point: { lat: 50.0672, lng: 14.4718, stadium: 'Fortuna Arena', city: 'Prague', country: 'Czechia', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['croatia', 'croacia'], point: { lat: 45.8189, lng: 16.0181, stadium: 'Maksimir', city: 'Zagreb', country: 'Croatia', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['serbia'], point: { lat: 44.7832, lng: 20.4649, stadium: 'Rajko Mitić Stadium', city: 'Belgrade', country: 'Serbia', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['denmark', 'dinamarca', 'superliga'], point: { lat: 55.7028, lng: 12.5722, stadium: 'Parken Stadium', city: 'Copenhagen', country: 'Denmark', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['sweden', 'suecia', 'allsvenskan'], point: { lat: 59.3728, lng: 18.0002, stadium: 'Strawberry Arena', city: 'Stockholm', country: 'Sweden', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['norway', 'noruega', 'eliteserien'], point: { lat: 59.9489, lng: 10.7343, stadium: 'Ullevaal Stadion', city: 'Oslo', country: 'Norway', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['romania', 'rumania'], point: { lat: 44.4372, lng: 26.1525, stadium: 'Arena Națională', city: 'Bucharest', country: 'Romania', region: 'europe', utcOffsetHours: 2 } },
  { aliases: ['hungary', 'hungria'], point: { lat: 47.5032, lng: 19.0982, stadium: 'Puskás Aréna', city: 'Budapest', country: 'Hungary', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['ireland', 'irlanda'], point: { lat: 53.3352, lng: -6.2285, stadium: 'Aviva Stadium', city: 'Dublin', country: 'Ireland', region: 'europe', utcOffsetHours: 0 } },
  { aliases: ['russia', 'rusia'], point: { lat: 55.7158, lng: 37.5537, stadium: 'Luzhniki Stadium', city: 'Moscow', country: 'Russia', region: 'europe', utcOffsetHours: 3 } },
  { aliases: ['israel'], point: { lat: 32.0518, lng: 34.7614, stadium: 'Bloomfield Stadium', city: 'Tel Aviv', country: 'Israel', region: 'world', utcOffsetHours: 2 } },
  { aliases: ['argentina', 'liga profesional', 'copa de la liga'], point: { lat: -34.6037, lng: -58.3816, stadium: 'Buenos Aires Arena', city: 'Buenos Aires', country: 'Argentina', region: 'americas', utcOffsetHours: -3 } },
  { aliases: ['brazil', 'brasil', 'brasileirao', 'copa do brasil'], point: { lat: -22.9122, lng: -43.2302, stadium: 'Maracanã', city: 'Rio de Janeiro', country: 'Brazil', region: 'americas', utcOffsetHours: -3 } },
  { aliases: ['mexico', 'liga mx'], point: { lat: 19.3029, lng: -99.1505, stadium: 'Estadio Azteca', city: 'Ciudad de México', country: 'Mexico', region: 'americas', utcOffsetHours: -6 } },
  { aliases: ['usa', 'united states', 'estados unidos', 'mls'], point: { lat: 40.7128, lng: -74.006, stadium: 'MetLife Stadium', city: 'New York', country: 'USA', region: 'americas', utcOffsetHours: -5 } },
  { aliases: ['canada'], point: { lat: 43.6332, lng: -79.4186, stadium: 'BMO Field', city: 'Toronto', country: 'Canada', region: 'americas', utcOffsetHours: -5 } },
  { aliases: ['colombia', 'categoria primera'], point: { lat: 4.6459, lng: -74.0775, stadium: 'El Campín', city: 'Bogotá', country: 'Colombia', region: 'americas', utcOffsetHours: -5 } },
  { aliases: ['chile'], point: { lat: -33.4646, lng: -70.6105, stadium: 'Estadio Nacional', city: 'Santiago', country: 'Chile', region: 'americas', utcOffsetHours: -3 } },
  { aliases: ['uruguay'], point: { lat: -34.8944, lng: -56.1528, stadium: 'Estadio Centenario', city: 'Montevideo', country: 'Uruguay', region: 'americas', utcOffsetHours: -3 } },
  { aliases: ['peru'], point: { lat: -12.0673, lng: -77.0338, stadium: 'Estadio Nacional', city: 'Lima', country: 'Peru', region: 'americas', utcOffsetHours: -5 } },
  { aliases: ['ecuador'], point: { lat: -0.1774, lng: -78.4767, stadium: 'Estadio Olímpico Atahualpa', city: 'Quito', country: 'Ecuador', region: 'americas', utcOffsetHours: -5 } },
  { aliases: ['paraguay'], point: { lat: -25.2916, lng: -57.6574, stadium: 'Defensores del Chaco', city: 'Asunción', country: 'Paraguay', region: 'americas', utcOffsetHours: -4 } },
  { aliases: ['bolivia'], point: { lat: -16.4994, lng: -68.1228, stadium: 'Hernando Siles', city: 'La Paz', country: 'Bolivia', region: 'americas', utcOffsetHours: -4 } },
  { aliases: ['venezuela'], point: { lat: 10.491, lng: -66.8856, stadium: 'Estadio Olímpico UCV', city: 'Caracas', country: 'Venezuela', region: 'americas', utcOffsetHours: -4 } },
  { aliases: ['costa rica'], point: { lat: 9.9367, lng: -84.1077, stadium: 'Estadio Nacional', city: 'San José', country: 'Costa Rica', region: 'americas', utcOffsetHours: -6 } },
  { aliases: ['morocco', 'marruecos', 'botola'], point: { lat: 33.5829, lng: -7.6469, stadium: 'Stade Mohammed V', city: 'Casablanca', country: 'Morocco', region: 'world', utcOffsetHours: 1 } },
  { aliases: ['algeria', 'argelia'], point: { lat: 36.7599, lng: 2.995, stadium: 'Stade 5 Juillet 1962', city: 'Algiers', country: 'Algeria', region: 'world', utcOffsetHours: 1 } },
  { aliases: ['tunisia', 'tunez'], point: { lat: 36.7478, lng: 10.2729, stadium: 'Stade Hammadi Agrebi', city: 'Tunis', country: 'Tunisia', region: 'world', utcOffsetHours: 1 } },
  { aliases: ['egypt', 'egipto'], point: { lat: 30.0692, lng: 31.3122, stadium: 'Cairo International Stadium', city: 'Cairo', country: 'Egypt', region: 'world', utcOffsetHours: 2 } },
  { aliases: ['south africa', 'sudafrica'], point: { lat: -26.2348, lng: 27.9827, stadium: 'FNB Stadium', city: 'Johannesburg', country: 'South Africa', region: 'world', utcOffsetHours: 2 } },
  { aliases: ['nigeria'], point: { lat: 6.4974, lng: 3.3646, stadium: 'Teslim Balogun Stadium', city: 'Lagos', country: 'Nigeria', region: 'world', utcOffsetHours: 1 } },
  { aliases: ['saudi', 'arabia saudita', 'saudi pro'], point: { lat: 24.7136, lng: 46.6753, stadium: 'King Fahd Stadium', city: 'Riyadh', country: 'Saudi Arabia', region: 'world', utcOffsetHours: 3 } },
  { aliases: ['qatar', 'catar'], point: { lat: 25.4209, lng: 51.4904, stadium: 'Lusail Stadium', city: 'Doha', country: 'Qatar', region: 'world', utcOffsetHours: 3 } },
  { aliases: ['uae', 'emiratos'], point: { lat: 25.2048, lng: 55.2708, stadium: 'Zayed Sports City', city: 'Dubai', country: 'UAE', region: 'world', utcOffsetHours: 4 } },
  { aliases: ['japan', 'japon', 'j1 league', 'j-league'], point: { lat: 35.6779, lng: 139.7145, stadium: 'Japan National Stadium', city: 'Tokyo', country: 'Japan', region: 'world', utcOffsetHours: 9 } },
  { aliases: ['south korea', 'korea', 'corea', 'k league'], point: { lat: 37.5683, lng: 126.8973, stadium: 'Seoul World Cup Stadium', city: 'Seoul', country: 'South Korea', region: 'world', utcOffsetHours: 9 } },
  { aliases: ['china', 'super league china'], point: { lat: 39.9333, lng: 116.4472, stadium: 'Workers Stadium', city: 'Beijing', country: 'China', region: 'world', utcOffsetHours: 8 } },
  { aliases: ['australia', 'a-league'], point: { lat: -37.82, lng: 144.9834, stadium: 'MCG', city: 'Melbourne', country: 'Australia', region: 'world', utcOffsetHours: 11 } },
  { aliases: ['india', 'isl'], point: { lat: 22.5689, lng: 88.4092, stadium: 'Salt Lake Stadium', city: 'Kolkata', country: 'India', region: 'world', utcOffsetHours: 5.5 } },
  { aliases: ['indonesia'], point: { lat: -6.2186, lng: 106.8026, stadium: 'Gelora Bung Karno', city: 'Jakarta', country: 'Indonesia', region: 'world', utcOffsetHours: 7 } },
  { aliases: ['thailand', 'tailandia'], point: { lat: 13.7554, lng: 100.6223, stadium: 'Rajamangala Stadium', city: 'Bangkok', country: 'Thailand', region: 'world', utcOffsetHours: 7 } },
  { aliases: ['iran'], point: { lat: 35.7244, lng: 51.2756, stadium: 'Azadi Stadium', city: 'Tehran', country: 'Iran', region: 'world', utcOffsetHours: 3.5 } },
  { aliases: ['iraq'], point: { lat: 33.3152, lng: 44.3661, stadium: 'Basra International Stadium', city: 'Baghdad', country: 'Iraq', region: 'world', utcOffsetHours: 3 } },
  { aliases: ['champions league', 'uefa', 'europa league', 'conference league'], point: { lat: 46.3736, lng: 6.2389, stadium: 'UEFA Arena', city: 'Nyon', country: 'Switzerland', region: 'europe', utcOffsetHours: 1 } },
  { aliases: ['libertadores', 'sudamericana', 'conmebol'], point: { lat: -25.2637, lng: -57.5759, stadium: 'CONMEBOL Arena', city: 'Asunción', country: 'Paraguay', region: 'americas', utcOffsetHours: -4 } },
  { aliases: ['concacaf'], point: { lat: 25.7617, lng: -80.1918, stadium: 'CONCACAF Arena', city: 'Miami', country: 'USA', region: 'americas', utcOffsetHours: -5 } },
];

function normalizeGeoText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function matchesAlias(normalizedText: string, alias: string): boolean {
  if (!normalizedText || !alias) return false;
  if (normalizedText === alias) return true;
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
  return rx.test(normalizedText);
}

function findClubStadium(teamName: string | undefined): StadiumGeoPoint | null {
  if (!teamName) return null;
  const norm = normalizeGeoText(teamName);
  if (!norm) return null;
  for (const entry of CLUB_STADIUMS) {
    for (const alias of entry.aliases) {
      if (matchesAlias(norm, alias)) {
        return entry.point;
      }
    }
  }
  return null;
}

function findCentroid(text: string | undefined): CentroidEntry['point'] | null {
  if (!text) return null;
  const norm = normalizeGeoText(text);
  if (!norm) return null;
  for (const entry of COUNTRY_CENTROIDS) {
    for (const alias of entry.aliases) {
      if (matchesAlias(norm, alias)) {
        return entry.point;
      }
    }
  }
  return null;
}

function applyDeterministicJitter(
  base: GeoCoord,
  seed: string,
  spreadDeg: number
): GeoCoord {
  const h1 = hashSeed(`${seed}:lat`);
  const h2 = hashSeed(`${seed}:lng`);
  const dLat = ((h1 % 1000) / 999 - 0.5) * spreadDeg * 2;
  const dLng = ((h2 % 1000) / 999 - 0.5) * spreadDeg * 2;
  const lat = Math.max(-72, Math.min(72, base.lat + dLat));
  const lng = ((((base.lng + dLng) + 180) % 360) + 360) % 360 - 180;
  return { lat, lng };
}

export interface ResolveMatchStadiumInput {
  id: string;
  homeTeam: string;
  awayTeam: string;
  countryName?: string;
  leagueName?: string;
}

export function resolveMatchStadium(
  input: ResolveMatchStadiumInput
): ResolvedMatchStadium {
  const homeMatch = findClubStadium(input.homeTeam);
  if (homeMatch) {
    return { ...homeMatch, precision: 'stadium' };
  }

  const awayMatch = findClubStadium(input.awayTeam);
  if (awayMatch) {
    return { ...awayMatch, precision: 'stadium' };
  }

  const seed = `${input.id}:${input.homeTeam}:${input.awayTeam}`;

  const countryCentroid = findCentroid(input.countryName);
  if (countryCentroid) {
    const jittered = applyDeterministicJitter(countryCentroid, seed, 1.35);
    return {
      ...countryCentroid,
      lat: jittered.lat,
      lng: jittered.lng,
      precision: 'country',
    };
  }

  const leagueCentroid = findCentroid(input.leagueName);
  if (leagueCentroid) {
    const jittered = applyDeterministicJitter(leagueCentroid, seed, 1.9);
    return {
      ...leagueCentroid,
      lat: jittered.lat,
      lng: jittered.lng,
      precision: 'league',
    };
  }

  const fallback = applyDeterministicJitter({ lat: 36, lng: 8 }, seed, 18);
  return {
    lat: fallback.lat,
    lng: fallback.lng,
    stadium: input.leagueName || 'International Arena',
    city: input.countryName || 'World',
    country: input.countryName || 'World',
    region: 'world',
    precision: 'global',
  };
}

/** Great-circle distance in kilometers between two coordinates (Haversine). */
export function computeDistanceKm(a: GeoCoord, b: GeoCoord): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(earthRadiusKm * c);
}

/** Estimated commercial flight duration string from great-circle distance. */
export function formatFlightTime(distanceKm: number): string {
  if (distanceKm < 120) {
    return `${Math.max(15, Math.round(distanceKm / 1.4))} min`;
  }
  // Average cruising speed ~820 km/h + ~30 min takeoff/landing overhead
  const totalMinutes = Math.round((distanceKm / 820) * 60 + 30);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${String(minutes).padStart(2, '0')} min`;
}

/** Computes approximate local HH:MM time at a stadium given longitude or explicit UTC offset. */
export function computeStadiumLocalTime(
  lng: number,
  utcOffsetHours?: number,
  referenceMs: number = Date.now()
): string {
  const offset =
    typeof utcOffsetHours === 'number' && Number.isFinite(utcOffsetHours)
      ? utcOffsetHours
      : Math.round(lng / 15);
  const shifted = new Date(referenceMs + offset * 3_600_000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  const sign = offset >= 0 ? '+' : '';
  return `${hh}:${mm} (UTC${sign}${offset})`;
}
