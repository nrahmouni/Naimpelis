export type LightTemperatureId = 'tungsten' | 'twilight' | 'gallery';

export type PavilionCameraPreset = 'facade' | 'courtyard' | 'aerial';

export interface LightSceneSpec {
  id: LightTemperatureId;
  kelvinLabel: string;
  name: string;
  description: string;
  keyColor: string;
  beamColor: string;
  ambientColor: string;
  fogColor: string;
  backgroundHex: string;
  keyIntensity: number;
  beamOpacity: number;
  exposure: number;
}

export interface ArchitecturalWork {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  year: string;
  city: string;
  discipline: string;
  areaSqm: string;
  lightSpec: string;
  client: string;
  image: string;
  imageAlt: string;
  summary: string;
  materials: readonly string[];
}

export interface CaseStudyLayer {
  id: 'structure' | 'photometry' | 'built';
  index: string;
  title: string;
  subtitle: string;
  description: string;
  metrics: readonly { label: string; value: string }[];
}

export interface MaterialSampleSpec {
  id: string;
  code: string;
  name: string;
  origin: string;
  densityKgM3: number;
  absorptionAw: string;
  reflectanceLrv: string;
  application: string;
  surfaceColor: string;
  textColor: string;
  accentStripe: string;
  width: number;
  height: number;
  mass: number;
  restitution: number;
}

export const LIGHT_SCENES: readonly LightSceneSpec[] = [
  {
    id: 'tungsten',
    kelvinLabel: '2700K',
    name: 'Tungsteno',
    description: 'Haz rasante cálido de 14° sobre hormigón visto y lámina de agua.',
    keyColor: '#F59E0B',
    beamColor: '#FBBF24',
    ambientColor: '#2A241E',
    fogColor: '#0D0C0B',
    backgroundHex: '#0B0B0C',
    keyIntensity: 4.4,
    beamOpacity: 0.16,
    exposure: 1.08,
  },
  {
    id: 'twilight',
    kelvinLabel: '4200K',
    name: 'Crepúsculo',
    description: 'Contraste arquitectónico entre luz cenital fría y latón cepillado.',
    keyColor: '#E2E8F0',
    beamColor: '#CBD5E1',
    ambientColor: '#1E2530',
    fogColor: '#0C0E12',
    backgroundHex: '#0A0C10',
    keyIntensity: 3.6,
    beamOpacity: 0.11,
    exposure: 1.02,
  },
  {
    id: 'gallery',
    kelvinLabel: '5600K',
    name: 'Galería',
    description: 'Luz diurna calibrada CRI 97 para lectura fiel de textura y junta.',
    keyColor: '#FFFBEB',
    beamColor: '#FEF3C7',
    ambientColor: '#2E2D2A',
    fogColor: '#121211',
    backgroundHex: '#101010',
    keyIntensity: 4.0,
    beamOpacity: 0.12,
    exposure: 1.14,
  },
];

export const ARCHITECTURAL_WORKS: readonly ArchitecturalWork[] = [
  {
    id: 'pabellon-luz',
    code: 'O—01',
    title: 'Pabellón de Luz',
    subtitle: 'Escenografía permanente en hormigón y agua',
    year: '2026',
    city: 'Barcelona',
    discipline: 'Pabellón & Luz',
    areaSqm: '640 m²',
    lightSpec: '2700K · 14° · CRI 97',
    client: 'Fundación Espai Nord',
    image: '/vertice/pabellon-luz.jpg',
    imageAlt:
      'Pabellón brutalista de hormigón visto con haz diagonal de luz tungsteno y estanque reflectante',
    summary:
      'Un voladizo de hormigón encofrado de once metros secciona la luz del atardecer mediante una ranura cenital continua. El estanque de basalto duplica la geometría del haz y reduce el eco del vestíbulo.',
    materials: ['Hormigón encofrado', 'Basalto apomazado', 'Latón cepillado'],
  },
  {
    id: 'corredor-corten',
    code: 'O—02',
    title: 'Corredor Corten',
    subtitle: 'Galería de tránsito y celosía de vidrio estriado',
    year: '2025',
    city: 'Zúrich',
    discipline: 'Arquitectura Expositiva',
    areaSqm: '410 m²',
    lightSpec: '2900K · Lineal rasante',
    client: 'Kunsthalle Limmat',
    image: '/vertice/corredor-corten.jpg',
    imageAlt:
      'Corredor de acero Corten oxidado combinado con paneles de vidrio estriado retroiluminados en ámbar',
    summary:
      'Planchas de acero Corten preoxidado absorben la luz periférica mientras los tabiques de vidrio acanalado difunden una luminancia cálida sin deslumbramiento directo sobre las piezas de archivo.',
    materials: ['Acero Corten 8 mm', 'Vidrio estriado templado', 'Caliza mate'],
  },
  {
    id: 'atrio-laton',
    code: 'O—03',
    title: 'Atrio Latón',
    subtitle: 'Monolito lumínico suspendido en piedra volcánica',
    year: '2025',
    city: 'Basilea',
    discipline: 'Instalación Lumínica',
    areaSqm: '890 m²',
    lightSpec: '2400K–3000K · Dim-to-warm',
    client: 'Museo de Arte Aplicado',
    image: '/vertice/atrio-laton.jpg',
    imageAlt:
      'Monolito escultórico de latón cepillado suspendido en el centro de un atrio de basalto oscuro',
    summary:
      'Una viga hueca de latón satinado de cuatro toneladas flota a seis metros sobre el pavimento de basalto. Su óptica interna proyecta un cono de luz calibrado que acompaña el paso del visitante.',
    materials: ['Latón cepillado', 'Basalto negro', 'Acero pavonado'],
  },
  {
    id: 'fachada-vidrio',
    code: 'O—04',
    title: 'Pabellón Vidrio',
    subtitle: 'Envolvente translúcida para archivo sonoro',
    year: '2024',
    city: 'Bilbao',
    discipline: 'Espacio Cultural',
    areaSqm: '520 m²',
    lightSpec: '3000K · Envolvente difusa',
    client: 'Archivo Contemporáneo Ría',
    image: '/vertice/fachada-vidrio.jpg',
    imageAlt:
      'Pabellón cultural nocturno de vidrio estriado y acero ennegrecido iluminado con luz cálida interior',
    summary:
      'Al caer el crepúsculo, la doble piel de vidrio estriado transforma el edificio en una linterna serena. La estructura de acero ennegrecido ordena el ritmo vertical de la plaza sin artificio.',
    materials: ['Vidrio estriado doble', 'Aluminio pavonado', 'Roble ahumado'],
  },
];

export const CASE_STUDY_LAYERS: readonly CaseStudyLayer[] = [
  {
    id: 'structure',
    index: '01',
    title: 'Planta estructural',
    subtitle: 'Voladizo postensado y lámina de agua',
    description:
      'Tres planos de hormigón encofrado organizan el recorrido en compresión y apertura. La cubierta de 11,4 m en voladizo libera por completo la esquina norte sobre el estanque perimetral.',
    metrics: [
      { label: 'Luz libre', value: '11,4 m' },
      { label: 'Espesor losa', value: '420 mm' },
      { label: 'Estanque', value: '78 m²' },
    ],
  },
  {
    id: 'photometry',
    index: '02',
    title: 'Diagrama lumínico',
    subtitle: 'Óptica cenital rasante y rebote especular',
    description:
      'El foso de luz lineal integra proyectores de 2700K con óptica elíptica de 14°. El ángulo de incidencia dirige la luz hacia la lámina de agua, devolviendo un lavado cálido indirecto al soffit.',
    metrics: [
      { label: 'Temperatura', value: '2700 K' },
      { label: 'Apertura haz', value: '14°' },
      { label: 'Iluminancia', value: '185 lx' },
    ],
  },
  {
    id: 'built',
    index: '03',
    title: 'Espacio construido',
    subtitle: 'Pabellón de Luz · Fundación Espai Nord',
    description:
      'La obra final elimina cualquier luminaria visible al ojo del visitante. Solo permanecen la masa mineral, el filo del reflejo sobre el agua y el silencio acústico controlado.',
    metrics: [
      { label: 'Reverberación', value: 'RT60 1,3 s' },
      { label: 'Índice CRI', value: '97 Ra' },
      { label: 'Ejecución', value: '14 meses' },
    ],
  },
];

export const MATERIAL_SAMPLES: readonly MaterialSampleSpec[] = [
  {
    id: 'concrete',
    code: 'M—01',
    name: 'Hormigón visto',
    origin: 'Encofrado pino cepillado',
    densityKgM3: 2420,
    absorptionAw: '0,05 αw',
    reflectanceLrv: '32 % LRV',
    application: 'Muros portantes y losa de cubierta en voladizo.',
    surfaceColor: '#3B3A38',
    textColor: '#EFECE6',
    accentStripe: '#78746C',
    width: 174,
    height: 62,
    mass: 2.6,
    restitution: 0.24,
  },
  {
    id: 'corten',
    code: 'M—02',
    name: 'Acero Corten',
    origin: 'Patina estable 8 mm',
    densityKgM3: 7850,
    absorptionAw: '0,02 αw',
    reflectanceLrv: '14 % LRV',
    application: 'Deflectores de acceso y paramentos de transición.',
    surfaceColor: '#6D3721',
    textColor: '#F5ECE4',
    accentStripe: '#C2673E',
    width: 162,
    height: 58,
    mass: 3.1,
    restitution: 0.34,
  },
  {
    id: 'fluted-glass',
    code: 'M—03',
    name: 'Vidrio estriado',
    origin: 'Templado paso 12 mm',
    densityKgM3: 2500,
    absorptionAw: '0,04 αw',
    reflectanceLrv: '68 % LRV',
    application: 'Difusión lineal de luz y particiones translúcidas.',
    surfaceColor: '#D6D2C9',
    textColor: '#141413',
    accentStripe: '#8C887F',
    width: 168,
    height: 56,
    mass: 1.9,
    restitution: 0.42,
  },
  {
    id: 'brass',
    code: 'M—04',
    name: 'Latón cepillado',
    origin: 'Aleación CuZn37 mate',
    densityKgM3: 8440,
    absorptionAw: '0,01 αw',
    reflectanceLrv: '54 % LRV',
    application: 'Monolitos suspendidos, umbrales y ópticas internas.',
    surfaceColor: '#B8893A',
    textColor: '#12100C',
    accentStripe: '#E5BE73',
    width: 170,
    height: 58,
    mass: 3.4,
    restitution: 0.38,
  },
  {
    id: 'basalt',
    code: 'M—05',
    name: 'Basalto pulido',
    origin: 'Cantera volcánica 30 mm',
    densityKgM3: 2910,
    absorptionAw: '0,03 αw',
    reflectanceLrv: '9 % LRV',
    application: 'Fondo de lámina de agua y zócalos de alta absorción.',
    surfaceColor: '#1B1C1E',
    textColor: '#EFECE6',
    accentStripe: '#474A50',
    width: 164,
    height: 60,
    mass: 2.9,
    restitution: 0.22,
  },
  {
    id: 'limestone',
    code: 'M—06',
    name: 'Piedra caliza',
    origin: 'Corte apomazado mate',
    densityKgM3: 2280,
    absorptionAw: '0,08 αw',
    reflectanceLrv: '62 % LRV',
    application: 'Pavimentos de galería y bancadas monolíticas.',
    surfaceColor: '#E5DFD3',
    textColor: '#141413',
    accentStripe: '#B8B0A0',
    width: 166,
    height: 58,
    mass: 2.3,
    restitution: 0.28,
  },
  {
    id: 'smoked-oak',
    code: 'M—07',
    name: 'Roble ahumado',
    origin: 'Listón acústico ranurado',
    densityKgM3: 740,
    absorptionAw: '0,62 αw',
    reflectanceLrv: '18 % LRV',
    application: 'Revestimientos fonoabsorbentes de cámara de escucha.',
    surfaceColor: '#362920',
    textColor: '#EFECE6',
    accentStripe: '#7A5E49',
    width: 166,
    height: 56,
    mass: 1.3,
    restitution: 0.48,
  },
  {
    id: 'black-aluminum',
    code: 'M—08',
    name: 'Aluminio pavonado',
    origin: 'Extrusión anodizada negra',
    densityKgM3: 2700,
    absorptionAw: '0,02 αw',
    reflectanceLrv: '7 % LRV',
    application: 'Perfilería de fosos lumínicos y juntas de sombra.',
    surfaceColor: '#242426',
    textColor: '#EFECE6',
    accentStripe: '#D97706',
    width: 184,
    height: 54,
    mass: 1.7,
    restitution: 0.44,
  },
];

export const COMMISSION_TYPOLOGIES: readonly string[] = [
  'Exposición',
  'Pabellón efímero',
  'Dirección lumínica',
  'Espacio digital',
];
