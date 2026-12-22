export type SolidoFinishId = 'bone' | 'graphite' | 'titanium';

export interface SolidoFinishSpec {
  id: SolidoFinishId;
  label: string;
  code: string;
  bodyHex: string;
  plateHex: string;
  accentHex: string;
  roughness: number;
  metalness: number;
  swatchHex: string;
}

export interface ExplodedChapter {
  index: string;
  title: string;
  subtitle: string;
  description: string;
  metricLabel: string;
  metricValue: string;
  targetExplode: number;
}

export interface PhysicsPieceSpec {
  id: string;
  label: string;
  category: string;
  mass: number;
  width: number;
  height: number;
  variant: 'light' | 'dark' | 'accent';
  material: string;
  tolerance: string;
  summary: string;
}

export interface PrototypeProject {
  id: string;
  code: string;
  title: string;
  category: string;
  year: string;
  edition: string;
  imageSrc: string;
  imageAlt: string;
  metricPrimary: string;
  metricSecondary: string;
  summary: string;
  materials: string;
  dimensions: string;
  weight: string;
}

export const SOLIDO_FINISHES: readonly SolidoFinishSpec[] = [
  {
    id: 'bone',
    label: 'Hueso Anodizado',
    code: 'AL-6061-BN',
    bodyHex: '#DFDDD5',
    plateHex: '#CFCBC0',
    accentHex: '#FF4D00',
    roughness: 0.44,
    metalness: 0.42,
    swatchHex: '#DFDDD5',
  },
  {
    id: 'graphite',
    label: 'Grafito Mate',
    code: 'AL-6061-GR',
    bodyHex: '#252629',
    plateHex: '#18191C',
    accentHex: '#FF4D00',
    roughness: 0.48,
    metalness: 0.62,
    swatchHex: '#252629',
  },
  {
    id: 'titanium',
    label: 'Titanio Granallado',
    code: 'TI-G5-BB',
    bodyHex: '#9A9B96',
    plateHex: '#7D7E79',
    accentHex: '#FF4D00',
    roughness: 0.28,
    metalness: 0.88,
    swatchHex: '#9A9B96',
  },
];

export const EXPLODED_CHAPTERS: readonly ExplodedChapter[] = [
  {
    index: '01',
    title: 'Chasis mecanizado en bloque sólido',
    subtitle: 'Aluminio aeronáutico 6061-T6 fresado en 5 ejes',
    description:
      'Cada carcasa nace de un único lingote de aluminio anodizado sin tornillería visible en el plano frontal. El bisel perimetral de 1.2 mm reduce resonancias parásitas en frecuencias medias.',
    metricLabel: 'Tolerancia CNC',
    metricValue: '±0.02 mm',
    targetExplode: 0.12,
  },
  {
    index: '02',
    title: 'Arquitectura DSP de latencia ultrabaja',
    subtitle: 'Conversores balanceados de 32 bits y reloj térmico',
    description:
      'La placa multicapa de cuatro planos aísla por completo la alimentación USB-C del camino analógico. Cuatro motores de síntesis FM y sustractiva corren en paralelo sin ruido de fondo.',
    metricLabel: 'Latencia de audio',
    metricValue: '1.8 ms',
    targetExplode: 0.46,
  },
  {
    index: '03',
    title: 'Encoders magnéticos con moleteado radial',
    subtitle: 'Resolución sin desgaste mecánico ni holgura axial',
    description:
      'Siete diales torneados con doble rodamiento sellado y resistencia viscosa calibrada. El encoder maestro anodizado en naranja señal centraliza el barrido de filtro y nivel de salida.',
    metricLabel: 'Pasos por vuelta',
    metricValue: '4096 PPR',
    targetExplode: 0.78,
  },
  {
    index: '04',
    title: 'Óptica monocroma protegida en zafiro',
    subtitle: 'Visualización de forma de onda a 120 Hz',
    description:
      'Una ventana empotrada con tratamiento antirreflejo muestra armónicos, envolventes y telemetría en tiempo real con contraste total bajo luz solar directa.',
    metricLabel: 'Autonomía de campo',
    metricValue: '18 horas',
    targetExplode: 1.0,
  },
];

export const PHYSICS_PIECES: readonly PhysicsPieceSpec[] = [
  {
    id: 'piece-chassis',
    label: 'Aluminio 6061-T6',
    category: 'Estructura',
    mass: 2.2,
    width: 176,
    height: 52,
    variant: 'dark',
    material: 'Aleación aeroespacial fresada en 5 ejes',
    tolerance: '±0.02 mm',
    summary: 'Bloque monocasco anodizado con microtextura mate que disipa el calor del DSP de forma pasiva.',
  },
  {
    id: 'piece-encoder',
    label: 'Encoder 4096 PPR',
    category: 'Control',
    mass: 1.4,
    width: 168,
    height: 52,
    variant: 'accent',
    material: 'Aluminio anodizado naranja señal + acero inox',
    tolerance: '0.08° angular',
    summary: 'Sensor magnético Hall sin fricción de contacto con giro continuo y respuesta táctil amortiguada.',
  },
  {
    id: 'piece-dac',
    label: 'DAC 32-bit / 192 kHz',
    category: 'Audio',
    mass: 1.3,
    width: 184,
    height: 52,
    variant: 'light',
    material: 'Silicio con reloj de cristal compensado',
    tolerance: '124 dB DNR',
    summary: 'Etapa de conversión diferencial que entrega salida de línea balanceada y amplificador de auriculares de 300 ohmios.',
  },
  {
    id: 'piece-oled',
    label: 'OLED 120 Hz',
    category: 'Óptica',
    mass: 1.1,
    width: 138,
    height: 52,
    variant: 'light',
    material: 'Panel monocromo + cristal de zafiro 1.1 mm',
    tolerance: '900 nits pico',
    summary: 'Osciloscopio integrado con respuesta instantánea de píxel para lectura nítida en directo y exteriores.',
  },
  {
    id: 'piece-latency',
    label: 'Latencia 1.8 ms',
    category: 'DSP',
    mass: 1.2,
    width: 158,
    height: 52,
    variant: 'dark',
    material: 'Firmware determinista en C++ sin GC',
    tolerance: 'Jitter < 12 µs',
    summary: 'Motor de síntesis dedicado sobre núcleo en tiempo real para interpretación percusiva sin retardo perceptible.',
  },
  {
    id: 'piece-battery',
    label: 'Autonomía 18 h',
    category: 'Energía',
    mass: 1.9,
    width: 156,
    height: 52,
    variant: 'light',
    material: 'Celda LiFePO4 reemplazable por el usuario',
    tolerance: '3200 mAh',
    summary: 'Arquitectura reparable con cuatro tornillos Torx inferiores y carga rápida por USB-C PD.',
  },
  {
    id: 'piece-keys',
    label: '16 Teclas Táctiles',
    category: 'Mecánica',
    mass: 1.5,
    width: 170,
    height: 52,
    variant: 'light',
    material: 'Elastómero de silicona + cúpula metálica',
    tolerance: '1.1 mm recorrido',
    summary: 'Accionamiento seco y preciso con detección de velocidad y presión polifónica en matriz compacta.',
  },
  {
    id: 'piece-weight',
    label: 'Masa 410 g',
    category: 'Ergonomía',
    mass: 1.6,
    width: 132,
    height: 52,
    variant: 'dark',
    material: 'Centro de gravedad bajo equilibrado',
    tolerance: '±3 g',
    summary: 'Peso diseñado para permanecer firme sobre cualquier mesa sin deslizarse al accionar los diales.',
  },
  {
    id: 'piece-midi',
    label: 'USB-C & TRS MIDI',
    category: 'Conexión',
    mass: 1.1,
    width: 168,
    height: 52,
    variant: 'light',
    material: 'Conectores empotrados con anclaje al chasis',
    tolerance: 'Audio Class 2.0',
    summary: 'Interfaz de audio bidireccional sin drivers junto con entrada y salida de sincronización analógica.',
  },
  {
    id: 'piece-finish',
    label: 'Sin Tornillos Frontales',
    category: 'Estética',
    mass: 1.7,
    width: 196,
    height: 52,
    variant: 'accent',
    material: 'Cierre magnético y roscas ocultas',
    tolerance: 'Plano continuo',
    summary: 'Geometría depurada que prioriza la lectura funcional de cada control sin adornos superfluos.',
  },
];

export const PROTOTYPE_ARCHIVE: readonly PrototypeProject[] = [
  {
    id: 'proto-s01',
    code: 'S-01',
    title: 'S-01 Field Synthesizer',
    category: 'Instrumento portátil',
    year: '2026',
    edition: 'Serie numerada · 250 unidades',
    imageSrc: '/solido/s01-field.jpg',
    imageAlt: 'Sintetizador portátil de aluminio anodizado S-01 Field con dial naranja señal sobre hormigón',
    metricPrimary: '1.8 ms latencia',
    metricSecondary: '18 h autonomía',
    summary:
      'Sintetizador polifónico de campo mecanizado en aluminio 6061 con siete encoders magnéticos y motor acústico de cuatro voces.',
    materials: 'Aluminio anodizado 6061-T6, cristal de zafiro, acero inoxidable 316L',
    dimensions: '214 × 108 × 22 mm',
    weight: '410 g',
  },
  {
    id: 'proto-m04',
    code: 'M-04',
    title: 'M-04 Reference Monitor',
    category: 'Monitor de campo cercano',
    year: '2025',
    edition: 'Producción bajo pedido · 80 pares',
    imageSrc: '/solido/m04-monitor.jpg',
    imageAlt: 'Monitor de estudio monolítico M-04 en aluminio cepillado grafito con rejilla microperforada',
    metricPrimary: '38 Hz – 28 kHz',
    metricSecondary: '±1.2 dB respuesta',
    summary:
      'Recinto acústico sellado en aluminio extruido de 8 mm de espesor con guía de ondas integrada y rejilla microperforada acústicamente transparente.',
    materials: 'Aluminio cepillado grafito, acero microperforado, tweeter de berilio',
    dimensions: '248 × 146 × 182 mm',
    weight: '4.6 kg / unidad',
  },
  {
    id: 'proto-r02',
    code: 'R-02',
    title: 'R-02 Direct Turntable',
    category: 'Reproductor analógico',
    year: '2025',
    edition: 'Edición de estudio · 40 unidades',
    imageSrc: '/solido/r02-turntable.jpg',
    imageAlt: 'Tocadiscos de tracción directa R-02 en aluminio mecanizado con brazo recto de titanio',
    metricPrimary: '0.015 % wow & flutter',
    metricSecondary: '78 dB relación S/R',
    summary:
      'Plato de aluminio de alta inercia impulsado por motor sin núcleo y brazo recto de titanio con contrapeso de tungsteno moleteado.',
    materials: 'Aluminio mecanizado natural, titanio grado 5, tungsteno, delrin',
    dimensions: '420 × 336 × 96 mm',
    weight: '11.8 kg',
  },
  {
    id: 'proto-k09',
    code: 'K-09',
    title: 'K-09 Tactile Console',
    category: 'Controlador de mezcla',
    year: '2026',
    edition: 'Lote inaugural · 150 unidades',
    imageSrc: '/solido/k09-controller.jpg',
    imageAlt: 'Controlador rotativo modular K-09 en titanio granallado con anillo naranja anodizado',
    metricPrimary: '8192 pasos/giro',
    metricSecondary: '0.4 ms escaneo',
    summary:
      'Superficie de control de escritorio en titanio granallado con anillo maestro de gran diámetro y seis interruptores mecánicos silenciosos.',
    materials: 'Titanio granallado, aluminio naranja anodizado, PBT mate',
    dimensions: '148 × 98 × 28 mm',
    weight: '520 g',
  },
];
