import type { ChallengeScenario } from '../types';

export const CHALLENGES_PART_1: ChallengeScenario[] = [
  // =========================================================================
  // 1. [Básico — A Mano] Recta numérica interactiva de fracciones equivalentes y undo
  // =========================================================================
  {
    id: 'fractions-number-line',
    number: 1,
    title: 'Recta Numérica de Fracciones Equivalentes & Undo',
    level: 'basico',
    mode: 'a-mano',
    estimatedMinutes: 25,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Completa el dominio puro de fracciones equivalentes y una pila de deshacer (undo) estrictamente inmutable en un manipulativo escolar.',
    brief:
      'En una actividad de primaria, el alumnado compara fracciones sobre una recta numérica (0 a 1). Debes completar `domain/fractions.ts` (reducción por MCD, equivalencia exacta por producto cruzado y avance inmutable de la pila undo sin mutar arrays ni objetos previos) y conectar el botón Deshacer en el componente UI.',
    acceptanceCriteria: [
      '`gcd` y `simplifyFraction` reducen fracciones correctamente y validan denominador > 0.',
      '`areEquivalentFractions` compara fracciones por producto cruzado sin errores de coma flotante.',
      '`pushFractionStep` y `undoFractionStep` devuelven nuevos objetos sin mutar fixtures congelados con Object.freeze.',
      'La UI muestra la fracción activa, su equivalencia reducida y permite deshacer pasos.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade soporte para comparar orden (`compareFractions`: -1 | 0 | 1) y resalta en pantalla si la nueva fracción es mayor que 1/2.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}

export interface LineHistoryState {
  readonly current: Fraction;
  readonly past: readonly Fraction[];
}
`,
      'domain/fractions.ts': `import type { Fraction, LineHistoryState } from '../types';

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0 ? 1 : x;
}

export function simplifyFraction(frac: Fraction): Fraction {
  if (frac.denominator <= 0) {
    throw new Error('Denominador debe ser mayor que 0');
  }
  // TODO: reduce numerator y denominator usando gcd
  return frac;
}

export function areEquivalentFractions(a: Fraction, b: Fraction): boolean {
  if (a.denominator <= 0 || b.denominator <= 0) return false;
  // TODO: compara por producto cruzado
  return false;
}

export function pushFractionStep(state: LineHistoryState, next: Fraction): LineHistoryState {
  // TODO: retorna un nuevo LineHistoryState inmutable añadiendo state.current a past
  return state;
}

export function undoFractionStep(state: LineHistoryState): LineHistoryState {
  // TODO: desapila el último estado sin mutar state.past
  return state;
}
`,
      'hooks/useFractionLine.ts': `import { useCallback, useState } from 'react';
import type { Fraction, LineHistoryState } from '../types';
import { pushFractionStep, simplifyFraction, undoFractionStep } from '../domain/fractions';

const INITIAL: LineHistoryState = {
  current: { numerator: 1, denominator: 2 },
  past: [],
};

export function useFractionLine() {
  const [history, setHistory] = useState<LineHistoryState>(INITIAL);

  const selectFraction = useCallback((next: Fraction) => {
    setHistory((prev) => pushFractionStep(prev, next));
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => undoFractionStep(prev));
  }, []);

  return {
    current: history.current,
    simplified: simplifyFraction(history.current),
    canUndo: history.past.length > 0,
    selectFraction,
    undo,
  };
}
`,
      'components/NumberLineBoard.tsx': `import React from 'react';
import type { Fraction } from '../types';

interface Props {
  current: Fraction;
  simplified: Fraction;
  canUndo: boolean;
  onSelect: (frac: Fraction) => void;
  onUndo: () => void;
}

const PRESETS: readonly Fraction[] = [
  { numerator: 2, denominator: 4 },
  { numerator: 3, denominator: 6 },
  { numerator: 3, denominator: 4 },
];

export const NumberLineBoard: React.FC<Props> = ({
  current,
  simplified,
  canUndo,
  onSelect,
  onUndo,
}) => {
  const pct = Math.round((current.numerator / current.denominator) * 100);
  return (
    <section aria-label="Recta numérica de fracciones">
      <h3>
        Actual: {current.numerator}/{current.denominator} (Reducida: {simplified.numerator}/
        {simplified.denominator})
      </h3>
      <div data-testid="marker-pct">{pct}%</div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        {PRESETS.map((p) => (
          <button
            key={p.numerator + '-' + p.denominator}
            type="button"
            onClick={() => onSelect(p)}
          >
            {p.numerator}/{p.denominator}
          </button>
        ))}
        <button type="button" onClick={onUndo} disabled={!canUndo}>
          Deshacer
        </button>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { NumberLineBoard } from './components/NumberLineBoard';
import { useFractionLine } from './hooks/useFractionLine';

export default function App() {
  const { current, simplified, canUndo, selectFraction, undo } = useFractionLine();
  return (
    <main>
      <h2>Laboratorio de Fracciones</h2>
      <NumberLineBoard
        current={current}
        simplified={simplified}
        canUndo={canUndo}
        onSelect={selectFraction}
        onUndo={undo}
      />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent } from '@lab/test';
import {
  simplifyFraction,
  areEquivalentFractions,
  pushFractionStep,
  undoFractionStep,
} from './domain/fractions';
import App from './App';

describe('Recta numérica y dominio de fracciones', () => {
  it('simplifica fracciones y valida denominador positivo', () => {
    expect(simplifyFraction({ numerator: 6, denominator: 8 })).toEqual({
      numerator: 3,
      denominator: 4,
    });
    expect(() => simplifyFraction({ numerator: 1, denominator: 0 })).toThrow();
  });

  it('detecta equivalencia exacta por producto cruzado', () => {
    expect(areEquivalentFractions({ numerator: 1, denominator: 2 }, { numerator: 3, denominator: 6 })).toBe(true);
    expect(areEquivalentFractions({ numerator: 2, denominator: 3 }, { numerator: 3, denominator: 4 })).toBe(false);
  });

  it('gestiona push y undo de forma inmutable sin mutar fixtures congelados', () => {
    const initial = deepFreeze({
      current: { numerator: 1, denominator: 2 },
      past: [],
    });
    const next = pushFractionStep(initial, { numerator: 3, denominator: 4 });
    expect(next.current).toEqual({ numerator: 3, denominator: 4 });
    expect(next.past).toHaveLength(1);
    const frozenNext = deepFreeze(next);
    const undone = undoFractionStep(frozenNext);
    expect(undone.current).toEqual({ numerator: 1, denominator: 2 });
    expect(undone.past).toHaveLength(0);
  });

  it('permite seleccionar una fracción y deshacer en el componente', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('3/4'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('marker-pct').textContent).toBe('75%');
    fireEvent.click(view.getByText('Deshacer'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('marker-pct').textContent).toBe('50%');
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}

export interface LineHistoryState {
  readonly current: Fraction;
  readonly past: readonly Fraction[];
}
`,
      'domain/fractions.ts': `import type { Fraction, LineHistoryState } from '../types';

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0 ? 1 : x;
}

export function simplifyFraction(frac: Fraction): Fraction {
  if (!Number.isFinite(frac.denominator) || frac.denominator <= 0) {
    throw new Error('Denominador debe ser mayor que 0');
  }
  const divisor = gcd(frac.numerator, frac.denominator);
  return {
    numerator: frac.numerator / divisor,
    denominator: frac.denominator / divisor,
  };
}

export function areEquivalentFractions(a: Fraction, b: Fraction): boolean {
  if (a.denominator <= 0 || b.denominator <= 0) return false;
  return a.numerator * b.denominator === b.numerator * a.denominator;
}

export function pushFractionStep(state: LineHistoryState, next: Fraction): LineHistoryState {
  return {
    current: simplifyFraction(next),
    past: [...state.past, state.current],
  };
}

export function undoFractionStep(state: LineHistoryState): LineHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    current: previous,
    past: state.past.slice(0, -1),
  };
}
`,
      'hooks/useFractionLine.ts': `import { useCallback, useState } from 'react';
import type { Fraction, LineHistoryState } from '../types';
import { pushFractionStep, simplifyFraction, undoFractionStep } from '../domain/fractions';

const INITIAL: LineHistoryState = {
  current: { numerator: 1, denominator: 2 },
  past: [],
};

export function useFractionLine() {
  const [history, setHistory] = useState<LineHistoryState>(INITIAL);

  const selectFraction = useCallback((next: Fraction) => {
    setHistory((prev) => pushFractionStep(prev, next));
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => undoFractionStep(prev));
  }, []);

  return {
    current: history.current,
    simplified: simplifyFraction(history.current),
    canUndo: history.past.length > 0,
    selectFraction,
    undo,
  };
}
`,
      'components/NumberLineBoard.tsx': `import React from 'react';
import type { Fraction } from '../types';

interface Props {
  current: Fraction;
  simplified: Fraction;
  canUndo: boolean;
  onSelect: (frac: Fraction) => void;
  onUndo: () => void;
}

const PRESETS: readonly Fraction[] = [
  { numerator: 2, denominator: 4 },
  { numerator: 3, denominator: 6 },
  { numerator: 3, denominator: 4 },
];

export const NumberLineBoard: React.FC<Props> = ({
  current,
  simplified,
  canUndo,
  onSelect,
  onUndo,
}) => {
  const pct = Math.round((current.numerator / current.denominator) * 100);
  return (
    <section aria-label="Recta numérica de fracciones">
      <h3>
        Actual: {current.numerator}/{current.denominator} (Reducida: {simplified.numerator}/
        {simplified.denominator})
      </h3>
      <div data-testid="marker-pct">{pct}%</div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        {PRESETS.map((p) => (
          <button
            key={p.numerator + '-' + p.denominator}
            type="button"
            onClick={() => onSelect(p)}
          >
            {p.numerator}/{p.denominator}
          </button>
        ))}
        <button type="button" onClick={onUndo} disabled={!canUndo}>
          Deshacer
        </button>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { NumberLineBoard } from './components/NumberLineBoard';
import { useFractionLine } from './hooks/useFractionLine';

export default function App() {
  const { current, simplified, canUndo, selectFraction, undo } = useFractionLine();
  return (
    <main>
      <h2>Laboratorio de Fracciones</h2>
      <NumberLineBoard
        current={current}
        simplified={simplified}
        canUndo={canUndo}
        onSelect={selectFraction}
        onUndo={undo}
      />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent } from '@lab/test';
import {
  simplifyFraction,
  areEquivalentFractions,
  pushFractionStep,
  undoFractionStep,
} from './domain/fractions';
import App from './App';

describe('Recta numérica y dominio de fracciones', () => {
  it('simplifica fracciones y valida denominador positivo', () => {
    expect(simplifyFraction({ numerator: 6, denominator: 8 })).toEqual({
      numerator: 3,
      denominator: 4,
    });
    expect(() => simplifyFraction({ numerator: 1, denominator: 0 })).toThrow();
  });

  it('detecta equivalencia exacta por producto cruzado', () => {
    expect(areEquivalentFractions({ numerator: 1, denominator: 2 }, { numerator: 3, denominator: 6 })).toBe(true);
    expect(areEquivalentFractions({ numerator: 2, denominator: 3 }, { numerator: 3, denominator: 4 })).toBe(false);
  });

  it('gestiona push y undo de forma inmutable sin mutar fixtures congelados', () => {
    const initial = deepFreeze({
      current: { numerator: 1, denominator: 2 },
      past: [],
    });
    const next = pushFractionStep(initial, { numerator: 3, denominator: 4 });
    expect(next.current).toEqual({ numerator: 3, denominator: 4 });
    expect(next.past).toHaveLength(1);
    const frozenNext = deepFreeze(next);
    const undone = undoFractionStep(frozenNext);
    expect(undone.current).toEqual({ numerator: 1, denominator: 2 });
    expect(undone.past).toHaveLength(0);
  });

  it('permite seleccionar una fracción y deshacer en el componente', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('3/4'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('marker-pct').textContent).toBe('75%');
    fireEvent.click(view.getByText('Deshacer'));
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('marker-pct').textContent).toBe('50%');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect, deepFreeze } from '@lab/test';
import { simplifyFraction, areEquivalentFractions, undoFractionStep } from './domain/fractions';

describe('Hidden suite: Fracciones bordes e inmutabilidad', () => {
  it('simplifica negativos y casos múltiplos exactos', () => {
    expect(simplifyFraction({ numerator: 6, denominator: 18 })).toEqual({ numerator: 1, denominator: 3 });
    expect(simplifyFraction({ numerator: -4, denominator: 8 })).toEqual({ numerator: -1, denominator: 2 });
  });

  it('valida equivalencia cruzada y undo vacío sin mutar', () => {
    expect(areEquivalentFractions({ numerator: 3, denominator: 9 }, { numerator: 4, denominator: 12 })).toBe(true);
    const frozen = deepFreeze({ current: { numerator: 1, denominator: 2 }, past: [] });
    expect(undoFractionStep(frozen)).toEqual({ current: { numerator: 1, denominator: 2 }, past: [] });
  });
});
`,
    rubric: [
      { id: 'r1-gcd', label: 'Algoritmo GCD y simplificación exacta', weight: 35 },
      { id: 'r1-cross', label: 'Equivalencia por producto cruzado entero', weight: 25 },
      { id: 'r1-undo', label: 'Historial inmutable con deepFreeze', weight: 25 },
      { id: 'r1-arch', label: 'Frontera Clean Architecture y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q1-1',
        question: '¿Por qué evitamos comparar `a.numerator / a.denominator === b.numerator / b.denominator` en IEEE-754?',
        keyPoints: ['Imprecisión de punto flotante binario (0.1 + 0.2)', 'Producto cruzado entero exacto', 'Regla de denominador > 0'],
        sampleAnswer: 'En aritmética de punto flotante fracciones periódicas como 1/3 pueden sufrir redondeos. El producto cruzado a.num * b.den === b.num * a.den opera en enteros exactos tras validar denominadores positivos.',
      },
      {
        id: 'q1-2',
        question: '¿Cómo garantiza tu pila undo cero mutaciones y qué ocurriría si alguien usara Array.prototype.pop()?',
        keyPoints: ['slice(0, -1) y spread crean nuevas referencias', 'Object.freeze detecta mutación en modo estricto', 'React requiere nuevas referencias para detectar cambios'],
        sampleAnswer: 'Usar slice(0, -1) devuelve una nueva tupla sin alterar past. Con Array.pop() se muta in-place, rompiendo objetos congelados, memos de React y el historial temporal.',
      },
    ],
  },

  // =========================================================================
  // 2. [Básico — A Mano] Tablero Base-10 A11y + i18n decimal (3,5 vs 3.5)
  // =========================================================================
  {
    id: 'base-ten-a11y-i18n',
    number: 2,
    title: 'Tablero Base-10 Accesible (A11y) & Decimal i18n',
    level: 'basico',
    mode: 'a-mano',
    estimatedMinutes: 25,
    readingSeconds: 45,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Descompón números decimales por locale (3,5 vs 3.5) en bloques Base-10 con navegación por teclado y atributos ARIA correctos.',
    brief:
      'Los alumnos en España usan coma decimal ("3,5") mientras que en entornos internacionales usan punto ("3.5"). Implementa `parseLocalizedDecimal` y `decomposeBaseTen` en `domain/baseTen.ts` y soporta teclado (`ArrowUp`/`ArrowDown`) en el tablero accesible `components/BaseTenBoard.tsx`.',
    acceptanceCriteria: [
      '`parseLocalizedDecimal` acepta "3,5", "1.234,5" (es) y "3.5", "1,234.5" (en), devolviendo null ante texto inválido.',
      '`decomposeBaseTen` separa centenas, decenas, unidades y décimas sin errores de precisión.',
      'El tablero tiene role="slider" / aria-label / aria-valuenow y responde a ArrowUp / ArrowDown.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade tecla Shift+ArrowUp para incrementar directamente +1.0 unidad completa manteniendo décimas intactas.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export type DecimalLocale = 'es' | 'en';

export interface BaseTenBreakdown {
  readonly hundreds: number;
  readonly tens: number;
  readonly ones: number;
  readonly tenths: number;
}
`,
      'domain/baseTen.ts': `import type { BaseTenBreakdown, DecimalLocale } from '../types';

export function parseLocalizedDecimal(raw: string, locale: DecimalLocale): number | null {
  // TODO: parsea '3,5' en 'es' y '3.5' en 'en' rechazando entradas inválidas
  return null;
}

export function formatLocalizedDecimal(value: number, locale: DecimalLocale): string {
  const fixed = value.toFixed(1);
  return locale === 'es' ? fixed.replace('.', ',') : fixed;
}

export function decomposeBaseTen(value: number): BaseTenBreakdown {
  // TODO: descompone en hundreds, tens, ones, tenths trabajando en décimas enteras
  return { hundreds: 0, tens: 0, ones: 0, tenths: 0 };
}
`,
      'components/BaseTenBoard.tsx': `import React from 'react';
import type { DecimalLocale } from '../types';
import { decomposeBaseTen, formatLocalizedDecimal } from '../domain/baseTen';

interface Props {
  value: number;
  locale: DecimalLocale;
  onStepDelta: (deltaTenths: number) => void;
}

export const BaseTenBoard: React.FC<Props> = ({ value, locale, onStepDelta }) => {
  const parts = decomposeBaseTen(value);
  const formatted = formatLocalizedDecimal(value, locale);

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      onStepDelta(1);
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      onStepDelta(-1);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Tablero Base 10"
      aria-valuemin={0}
      aria-valuemax={999}
      aria-valuenow={value}
      onKeyDown={handleKeyDown}
      data-testid="base10-slider"
    >
      <div data-testid="formatted-val">{formatted}</div>
      <div data-testid="breakdown">
        C:{parts.hundreds} D:{parts.tens} U:{parts.ones} d:{parts.tenths}
      </div>
    </div>
  );
};
`,
      'App.tsx': `import React, { useState } from 'react';
import type { DecimalLocale } from './types';
import { parseLocalizedDecimal } from './domain/baseTen';
import { BaseTenBoard } from './components/BaseTenBoard';

export default function App() {
  const [locale, setLocale] = useState<DecimalLocale>('es');
  const [value, setValue] = useState<number>(3.5);
  const [inputText, setInputText] = useState<string>('3,5');

  const applyInput = (raw: string) => {
    setInputText(raw);
    const parsed = parseLocalizedDecimal(raw, locale);
    if (parsed !== null && parsed >= 0 && parsed <= 999) {
      setValue(parsed);
    }
  };

  const stepTenths = (delta: number) => {
    setValue((prev) => Math.max(0, Math.round(prev * 10 + delta) / 10));
  };

  return (
    <main>
      <label htmlFor="dec-input">Valor ({locale})</label>
      <input
        id="dec-input"
        aria-label="Valor decimal"
        value={inputText}
        onChange={(e) => applyInput(e.target.value)}
      />
      <button type="button" onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}>
        Cambiar idioma
      </button>
      <BaseTenBoard value={value} locale={locale} onStepDelta={stepTenths} />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { parseLocalizedDecimal, decomposeBaseTen } from './domain/baseTen';
import App from './App';

describe('Base-10 A11y e i18n decimal', () => {
  it('parsea correctamente decimales es (coma) y en (punto)', () => {
    expect(parseLocalizedDecimal('3,5', 'es')).toBe(3.5);
    expect(parseLocalizedDecimal('1.234,5', 'es')).toBe(1234.5);
    expect(parseLocalizedDecimal('3.5', 'en')).toBe(3.5);
    expect(parseLocalizedDecimal('abc', 'es')).toBeNull();
  });

  it('descompone sin errores de punto flotante', () => {
    expect(decomposeBaseTen(124.7)).toEqual({
      hundreds: 1,
      tens: 2,
      ones: 4,
      tenths: 7,
    });
  });

  it('soporta entrada localizada y teclado ArrowUp/ArrowDown en el slider', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const input = view.getByLabelText('Valor decimal');
    fireEvent.change(input, { target: { value: '12,4' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('breakdown').textContent).toContain('C:0 D:1 U:2 d:4');
    const slider = view.getByRole('slider', { name: 'Tablero Base 10' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('formatted-val').textContent).toBe('12,5');
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type DecimalLocale = 'es' | 'en';

export interface BaseTenBreakdown {
  readonly hundreds: number;
  readonly tens: number;
  readonly ones: number;
  readonly tenths: number;
}
`,
      'domain/baseTen.ts': `import type { BaseTenBreakdown, DecimalLocale } from '../types';

export function parseLocalizedDecimal(raw: string, locale: DecimalLocale): number | null {
  const trimmed = raw.trim().replace(/\\s+/g, '');
  if (!trimmed) return null;

  let normalized = trimmed;
  if (locale === 'es') {
    if (!/^-?\\d{1,3}(\\.\\d{3})*(,\\d+)?$|^-?\\d+(,\\d+)?$/.test(trimmed)) {
      return null;
    }
    normalized = trimmed.replace(/\\./g, '').replace(',', '.');
  } else {
    if (!/^-?\\d{1,3}(,\\d{3})*(\\.\\d+)?$|^-?\\d+(\\.\\d+)?$/.test(trimmed)) {
      return null;
    }
    normalized = trimmed.replace(/,/g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatLocalizedDecimal(value: number, locale: DecimalLocale): string {
  const fixed = value.toFixed(1);
  return locale === 'es' ? fixed.replace('.', ',') : fixed;
}

export function decomposeBaseTen(value: number): BaseTenBreakdown {
  const safe = Math.max(0, value);
  const totalTenths = Math.round(safe * 10);
  const tenths = totalTenths % 10;
  const whole = Math.floor(totalTenths / 10);
  const ones = whole % 10;
  const tens = Math.floor(whole / 10) % 10;
  const hundreds = Math.floor(whole / 100);
  return { hundreds, tens, ones, tenths };
}
`,
      'components/BaseTenBoard.tsx': `import React from 'react';
import type { DecimalLocale } from '../types';
import { decomposeBaseTen, formatLocalizedDecimal } from '../domain/baseTen';

interface Props {
  value: number;
  locale: DecimalLocale;
  onStepDelta: (deltaTenths: number) => void;
}

export const BaseTenBoard: React.FC<Props> = ({ value, locale, onStepDelta }) => {
  const parts = decomposeBaseTen(value);
  const formatted = formatLocalizedDecimal(value, locale);

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      onStepDelta(1);
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      onStepDelta(-1);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Tablero Base 10"
      aria-valuemin={0}
      aria-valuemax={999}
      aria-valuenow={value}
      onKeyDown={handleKeyDown}
      data-testid="base10-slider"
    >
      <div data-testid="formatted-val">{formatted}</div>
      <div data-testid="breakdown">
        C:{parts.hundreds} D:{parts.tens} U:{parts.ones} d:{parts.tenths}
      </div>
    </div>
  );
};
`,
      'App.tsx': `import React, { useState } from 'react';
import type { DecimalLocale } from './types';
import { parseLocalizedDecimal } from './domain/baseTen';
import { BaseTenBoard } from './components/BaseTenBoard';

export default function App() {
  const [locale, setLocale] = useState<DecimalLocale>('es');
  const [value, setValue] = useState<number>(3.5);
  const [inputText, setInputText] = useState<string>('3,5');

  const applyInput = (raw: string) => {
    setInputText(raw);
    const parsed = parseLocalizedDecimal(raw, locale);
    if (parsed !== null && parsed >= 0 && parsed <= 999) {
      setValue(parsed);
    }
  };

  const stepTenths = (delta: number) => {
    setValue((prev) => Math.max(0, Math.round(prev * 10 + delta) / 10));
  };

  return (
    <main>
      <label htmlFor="dec-input">Valor ({locale})</label>
      <input
        id="dec-input"
        aria-label="Valor decimal"
        value={inputText}
        onChange={(e) => applyInput(e.target.value)}
      />
      <button type="button" onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}>
        Cambiar idioma
      </button>
      <BaseTenBoard value={value} locale={locale} onStepDelta={stepTenths} />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { parseLocalizedDecimal, decomposeBaseTen } from './domain/baseTen';
import App from './App';

describe('Base-10 A11y e i18n decimal', () => {
  it('parsea correctamente decimales es (coma) y en (punto)', () => {
    expect(parseLocalizedDecimal('3,5', 'es')).toBe(3.5);
    expect(parseLocalizedDecimal('1.234,5', 'es')).toBe(1234.5);
    expect(parseLocalizedDecimal('3.5', 'en')).toBe(3.5);
    expect(parseLocalizedDecimal('abc', 'es')).toBeNull();
  });

  it('descompone sin errores de punto flotante', () => {
    expect(decomposeBaseTen(124.7)).toEqual({
      hundreds: 1,
      tens: 2,
      ones: 4,
      tenths: 7,
    });
  });

  it('soporta entrada localizada y teclado ArrowUp/ArrowDown en el slider', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    const input = view.getByLabelText('Valor decimal');
    fireEvent.change(input, { target: { value: '12,4' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('breakdown').textContent).toContain('C:0 D:1 U:2 d:4');
    const slider = view.getByRole('slider', { name: 'Tablero Base 10' });
    fireEvent.keyDown(slider, { key: 'ArrowUp' });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.getByTestId('formatted-val').textContent).toBe('12,5');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { parseLocalizedDecimal, decomposeBaseTen } from './domain/baseTen';

describe('Hidden suite: Base-10 bordes decimales', () => {
  it('normaliza espacios, ceros y rechaza separadores múltiples', () => {
    expect(parseLocalizedDecimal('  0,8 ', 'es')).toBe(0.8);
    expect(parseLocalizedDecimal('-2.5', 'en')).toBe(-2.5);
    expect(parseLocalizedDecimal('12,,3', 'es')).toBeNull();
  });

  it('descompone valores límite 999.9 sin drift binario', () => {
    expect(decomposeBaseTen(999.9)).toEqual({
      hundreds: 9,
      tens: 9,
      ones: 9,
      tenths: 9,
    });
  });
});
`,
    rubric: [
      { id: 'r2-parse', label: 'Parser estricto i18n (es/en)', weight: 30 },
      { id: 'r2-base10', label: 'Descomposición en décimas enteras', weight: 30 },
      { id: 'r2-a11y', label: 'Slider accesible ARIA + teclado', weight: 25 },
      { id: 'r2-arch', label: 'Arquitectura limpia sin any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q2-1',
        question: '¿Por qué `decomposeBaseTen(124.7)` falla si haces `(value % 1) * 10` con coma flotante?',
        keyPoints: ['124.7 % 1 es 0.7000000000000028 en IEEE-754', 'Multiplicar y redondear a décimas enteras primero'],
        sampleAnswer: 'En binario, 0.7 no es exacto y Math.floor((124.7 % 1) * 10) puede dar 6 en algunos decimales. Escalar con Math.round(value * 10) a enteros elimina el error de representación.',
      },
      {
        id: 'q2-2',
        question: '¿Qué atributos ARIA mínimos necesita un manipulativo interactivo para lectores de pantalla?',
        keyPoints: ['role semántico (slider)', 'tabIndex={0}', 'aria-valuemin/max/now', 'gestión KeyboardEvent + preventDefault en flechas'],
        sampleAnswer: 'Necesita role="slider", tabIndex={0}, aria-label descriptivo y aria-valuemin/max/valuenow actualizados para que NVDA/VoiceOver anuncien el cambio numérico en cada ArrowUp/ArrowDown.',
      },
    ],
  },

  // =========================================================================
  // 3. [Medium — A Mano] Motor adaptativo + Evaluador seguro sin eval
  // =========================================================================
  {
    id: 'adaptive-algebra-evaluator',
    number: 3,
    title: 'Motor Adaptativo & Evaluador Algebraico sin eval',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['tsEstricto', 'cleanArchitecture', 'testing'],
    summary:
      'Implementa un parser/evaluador Shunting-Yard seguro (cero eval/Function) y un motor adaptativo por rachas.',
    brief:
      'Construye `evaluateExpression(expr, vars)` en `domain/expressionEvaluator.ts` soportando `+`, `-`, `*`, `/`, `^`, paréntesis, números unarios negativos y sustitución de variables (`x`), sin usar `eval` ni `new Function`. Además implementa `nextAdaptiveState` en `domain/adaptiveEngine.ts` para subir dificultad tras 3 aciertos seguidos y bajar tras 2 fallos.',
    acceptanceCriteria: [
      'Precedencia correcta: `2 + 3 * 4 === 14`, `(2 + 3) * 4 === 20`, `2 ^ 3 + 1 === 9`.',
      'Soporte de variables (`2*x + 5` con `{ x: 4 } -> 13`).',
      'División entre cero o paréntesis desbalanceados lanzan Error explícito.',
      'Motor adaptativo inmutable sube de nivel (máx 5) en 3 aciertos y baja (mín 1) en 2 fallos.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade detección de multiplicación implícita como `2x` o `3(x+1)` antes de tokenizar.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export interface AdaptiveState {
  readonly level: number;
  readonly streakCorrect: number;
  readonly streakWrong: number;
}
`,
      'domain/expressionEvaluator.ts': `export function evaluateExpression(
  expr: string,
  variables: Record<string, number> = {}
): number {
  // TODO: Tokenizador + Shunting-Yard + RPN sin eval ni Function
  void expr;
  void variables;
  return 0;
}
`,
      'domain/adaptiveEngine.ts': `import type { AdaptiveState } from '../types';

export function nextAdaptiveState(
  state: AdaptiveState,
  isCorrect: boolean
): AdaptiveState {
  // TODO: racha de 3 aciertos -> sube level (max 5); racha de 2 fallos -> baja level (min 1)
  void isCorrect;
  return state;
}
`,
      'components/AlgebraTrainer.tsx': `import React, { useState } from 'react';
import { evaluateExpression } from '../domain/expressionEvaluator';
import { nextAdaptiveState } from '../domain/adaptiveEngine';
import type { AdaptiveState } from '../types';

export const AlgebraTrainer: React.FC = () => {
  const [expr, setExpr] = useState('2 * x + 3');
  const [xVal, setXVal] = useState('4');
  const [adaptive, setAdaptive] = useState<AdaptiveState>({
    level: 2,
    streakCorrect: 0,
    streakWrong: 0,
  });

  let resultLabel = '';
  try {
    resultLabel = String(evaluateExpression(expr, { x: Number(xVal) || 0 }));
  } catch (err) {
    resultLabel = err instanceof Error ? err.message : 'Error';
  }

  return (
    <section>
      <div>Nivel adaptativo: {adaptive.level}</div>
      <input aria-label="Expresión" value={expr} onChange={(e) => setExpr(e.target.value)} />
      <input aria-label="Valor de x" value={xVal} onChange={(e) => setXVal(e.target.value)} />
      <div data-testid="eval-result">Resultado: {resultLabel}</div>
      <button type="button" onClick={() => setAdaptive((s) => nextAdaptiveState(s, true))}>
        Registrar Acierto
      </button>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { AlgebraTrainer } from './components/AlgebraTrainer';

export default function App() {
  return (
    <main>
      <h2>Entrenador Algebraico</h2>
      <AlgebraTrainer />
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { evaluateExpression } from './domain/expressionEvaluator';
import { nextAdaptiveState } from './domain/adaptiveEngine';

describe('Evaluador algebraico seguro y motor adaptativo', () => {
  it('respeta precedencia de operadores, paréntesis y potencias', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluateExpression('2 ^ 3 + 1')).toBe(9);
    expect(evaluateExpression('-5 + 8')).toBe(3);
  });

  it('sustituye variables y lanza error ante división por cero o sintaxis inválida', () => {
    expect(evaluateExpression('2 * x + 5', { x: 4 })).toBe(13);
    expect(() => evaluateExpression('10 / (2 - 2)')).toThrow();
    expect(() => evaluateExpression('(2 + 3')).toThrow();
  });

  it('ajusta nivel de dificultad de forma inmutable por rachas', () => {
    let st = deepFreeze({ level: 2, streakCorrect: 2, streakWrong: 0 });
    st = deepFreeze(nextAdaptiveState(st, true));
    expect(st.level).toBe(3);
    expect(st.streakCorrect).toBe(0);
    st = deepFreeze(nextAdaptiveState(st, false));
    st = deepFreeze(nextAdaptiveState(st, false));
    expect(st.level).toBe(2);
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export interface AdaptiveState {
  readonly level: number;
  readonly streakCorrect: number;
  readonly streakWrong: number;
}
`,
      'domain/expressionEvaluator.ts': `type Token =
  | { type: 'num'; value: number }
  | { type: 'var'; name: string }
  | { type: 'op'; op: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

const PRECEDENCE: Record<string, number> = {
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
  '^': 3,
  'u-': 4,
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i += 1;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error('Número inválido');
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: 'var', name: ident });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      const prev = tokens[tokens.length - 1];
      const isUnary =
        ch === '-' &&
        (!prev || prev.type === 'op' || prev.type === 'lparen');
      tokens.push({ type: 'op', op: isUnary ? 'u-' : ch });
      i += 1;
      continue;
    }
    throw new Error(\`Carácter no permitido: \${ch}\`);
  }
  return tokens;
}

export function evaluateExpression(
  expr: string,
  variables: Record<string, number> = {}
): number {
  const tokens = tokenize(expr);
  if (tokens.length === 0) throw new Error('Expresión vacía');

  const output: Token[] = [];
  const ops: Token[] = [];

  for (const tok of tokens) {
    if (tok.type === 'num' || tok.type === 'var') {
      output.push(tok);
    } else if (tok.type === 'op') {
      while (ops.length > 0) {
        const top = ops[ops.length - 1];
        if (top.type !== 'op') break;
        const pTop = PRECEDENCE[top.op];
        const pCur = PRECEDENCE[tok.op];
        const rightAssoc = tok.op === '^' || tok.op === 'u-';
        if ((rightAssoc && pCur < pTop) || (!rightAssoc && pCur <= pTop)) {
          output.push(ops.pop() as Token);
        } else {
          break;
        }
      }
      ops.push(tok);
    } else if (tok.type === 'lparen') {
      ops.push(tok);
    } else if (tok.type === 'rparen') {
      let foundOpen = false;
      while (ops.length > 0) {
        const top = ops.pop() as Token;
        if (top.type === 'lparen') {
          foundOpen = true;
          break;
        }
        output.push(top);
      }
      if (!foundOpen) throw new Error('Paréntesis desbalanceados');
    }
  }

  while (ops.length > 0) {
    const top = ops.pop() as Token;
    if (top.type === 'lparen') throw new Error('Paréntesis desbalanceados');
    output.push(top);
  }

  const stack: number[] = [];
  for (const tok of output) {
    if (tok.type === 'num') {
      stack.push(tok.value);
    } else if (tok.type === 'var') {
      const val = variables[tok.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new Error(\`Variable desconocida: \${tok.name}\`);
      }
      stack.push(val);
    } else if (tok.type === 'op') {
      if (tok.op === 'u-') {
        const a = stack.pop();
        if (a === undefined) throw new Error('Expresión incompleta');
        stack.push(-a);
      } else {
        const b = stack.pop();
        const a = stack.pop();
        if (a === undefined || b === undefined) throw new Error('Expresión incompleta');
        if (tok.op === '+') stack.push(a + b);
        else if (tok.op === '-') stack.push(a - b);
        else if (tok.op === '*') stack.push(a * b);
        else if (tok.op === '/') {
          if (b === 0) throw new Error('División entre cero');
          stack.push(a / b);
        } else if (tok.op === '^') {
          stack.push(Math.pow(a, b));
        }
      }
    }
  }

  if (stack.length !== 1) throw new Error('Sintaxis inválida');
  return stack[0];
}
`,
      'domain/adaptiveEngine.ts': `import type { AdaptiveState } from '../types';

export function nextAdaptiveState(
  state: AdaptiveState,
  isCorrect: boolean
): AdaptiveState {
  if (isCorrect) {
    const nextCorrect = state.streakCorrect + 1;
    if (nextCorrect >= 3) {
      return {
        level: Math.min(5, state.level + 1),
        streakCorrect: 0,
        streakWrong: 0,
      };
    }
    return {
      level: state.level,
      streakCorrect: nextCorrect,
      streakWrong: 0,
    };
  }

  const nextWrong = state.streakWrong + 1;
  if (nextWrong >= 2) {
    return {
      level: Math.max(1, state.level - 1),
      streakCorrect: 0,
      streakWrong: 0,
    };
  }
  return {
    level: state.level,
    streakCorrect: 0,
    streakWrong: nextWrong,
  };
}
`,
      'components/AlgebraTrainer.tsx': `import React, { useState } from 'react';
import { evaluateExpression } from '../domain/expressionEvaluator';
import { nextAdaptiveState } from '../domain/adaptiveEngine';
import type { AdaptiveState } from '../types';

export const AlgebraTrainer: React.FC = () => {
  const [expr, setExpr] = useState('2 * x + 3');
  const [xVal, setXVal] = useState('4');
  const [adaptive, setAdaptive] = useState<AdaptiveState>({
    level: 2,
    streakCorrect: 0,
    streakWrong: 0,
  });

  let resultLabel = '';
  try {
    resultLabel = String(evaluateExpression(expr, { x: Number(xVal) || 0 }));
  } catch (err) {
    resultLabel = err instanceof Error ? err.message : 'Error';
  }

  return (
    <section>
      <div>Nivel adaptativo: {adaptive.level}</div>
      <input aria-label="Expresión" value={expr} onChange={(e) => setExpr(e.target.value)} />
      <input aria-label="Valor de x" value={xVal} onChange={(e) => setXVal(e.target.value)} />
      <div data-testid="eval-result">Resultado: {resultLabel}</div>
      <button type="button" onClick={() => setAdaptive((s) => nextAdaptiveState(s, true))}>
        Registrar Acierto
      </button>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { AlgebraTrainer } from './components/AlgebraTrainer';

export default function App() {
  return (
    <main>
      <h2>Entrenador Algebraico</h2>
      <AlgebraTrainer />
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { evaluateExpression } from './domain/expressionEvaluator';
import { nextAdaptiveState } from './domain/adaptiveEngine';

describe('Evaluador algebraico seguro y motor adaptativo', () => {
  it('respeta precedencia de operadores, paréntesis y potencias', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluateExpression('2 ^ 3 + 1')).toBe(9);
    expect(evaluateExpression('-5 + 8')).toBe(3);
  });

  it('sustituye variables y lanza error ante división por cero o sintaxis inválida', () => {
    expect(evaluateExpression('2 * x + 5', { x: 4 })).toBe(13);
    expect(() => evaluateExpression('10 / (2 - 2)')).toThrow();
    expect(() => evaluateExpression('(2 + 3')).toThrow();
  });

  it('ajusta nivel de dificultad de forma inmutable por rachas', () => {
    let st = deepFreeze({ level: 2, streakCorrect: 2, streakWrong: 0 });
    st = deepFreeze(nextAdaptiveState(st, true));
    expect(st.level).toBe(3);
    expect(st.streakCorrect).toBe(0);
    st = deepFreeze(nextAdaptiveState(st, false));
    st = deepFreeze(nextAdaptiveState(st, false));
    expect(st.level).toBe(2);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { evaluateExpression } from './domain/expressionEvaluator';
import { nextAdaptiveState } from './domain/adaptiveEngine';

describe('Hidden suite: Shunting-Yard fuzz determinista y bloqueo XSS', () => {
  it('bloquea intentos de inyección tipo constructor.constructor y acceso DOM', () => {
    expect(() => evaluateExpression("constructor.constructor('alert(1)')()")).toThrow();
    expect(() => evaluateExpression('window.location')).toThrow();
    expect(() => evaluateExpression('1; process')).toThrow();
  });

  it('verifica asociatividad derecha en potencias y fuzzing determinista PRNG', () => {
    expect(evaluateExpression('2 ^ 3 ^ 2')).toBe(512);
    expect(evaluateExpression('-(2 + 3) * 2')).toBe(-10);
    let seed = 1337;
    for (let i = 0; i < 15; i += 1) {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      const a = (seed % 9) + 1;
      const b = ((seed >>> 4) % 7) + 1;
      const x = ((seed >>> 8) % 5) + 1;
      expect(evaluateExpression(a + ' * x + ' + b + ' ^ 2', { x })).toBe(a * x + Math.pow(b, 2));
    }
    expect(nextAdaptiveState({ level: 5, streakCorrect: 2, streakWrong: 0 }, true).level).toBe(5);
    expect(nextAdaptiveState({ level: 1, streakCorrect: 0, streakWrong: 1 }, false).level).toBe(1);
  });
});
`,
    rubric: [
      { id: 'r3-parser', label: 'Tokenizer y Shunting-Yard en O(n)', weight: 35 },
      { id: 'r3-sec', label: 'Cero eval/Function y bloqueo de inyección', weight: 25 },
      { id: 'r3-adapt', label: 'Motor adaptativo inmutable (niveles 1..5)', weight: 25 },
      { id: 'r3-arch', label: 'Pureza de domain/ y tipado estricto', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q3-1',
        question: '¿Por qué es inaceptable usar `new Function("return " + expr)` en una plataforma educativa?',
        keyPoints: ['Inyección de código XSS (alert/document.cookie)', 'Sin control de variables ni sandbox', 'Shunting-Yard evalúa en O(n) con whitelist estricta'],
        sampleAnswer: 'new Function abre vector XSS si un alumno o payload manipulado introduce window/fetch/DOM. Un tokenizer + Shunting-Yard en O(n) sólo permite tokens matemáticos declarados.',
      },
      {
        id: 'q3-2',
        question: '¿Cómo gestionas la asociatividad derecha del operador `^` frente a la izquierda de `-` y `/`?',
        keyPoints: ['2^3^2 = 512', 'Comparador estricto (< vs <=) según asociatividad'],
        sampleAnswer: 'Para operadores asociativos a la izquierda (-, /) desapilamos cuando pCur <= pTop; para ^ o unario u- asociativos a la derecha, sólo desapilamos cuando pCur < pTop.',
      },
    ],
  },

  // =========================================================================
  // 4. [Medium — Refactoring] Desacoplar ClassroomProgressGodComponent.tsx (220 líneas)
  // =========================================================================
  {
    id: 'classroom-god-refactoring',
    number: 4,
    title: 'Refactoring Clean Architecture: God Component (220 líneas)',
    level: 'medium',
    mode: 'refactoring',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['cleanArchitecture', 'refactoring', 'tsEstricto'],
    summary:
      'Desacopla `ClassroomProgressGodComponent.tsx` (220 líneas con lógica mezclada, estado derivado en useEffect y alta complejidad) en domain/ + hooks/ + UI pura.',
    brief:
      'El archivo inicial `components/ClassroomProgressGodComponent.tsx` supera las 130 líneas (tiene >190 líneas), usa `useEffect` para derivar medias/totales, tiene alta complejidad ciclomática y mezcla cálculos de métricas con UI. Extráelo hacia `domain/classroomMetrics.ts`, `hooks/useClassroomBoard.ts` y componentes visuales delgados (< 130 líneas, complejidad <= 6).',
    acceptanceCriteria: [
      'Ningún `.tsx` supera las 130 líneas ni complejidad ciclomática > 6.',
      'Cero `useEffect` para sincronizar estado derivado (media o conteo de alumnos en riesgo).',
      'Toda la lógica de filtrado, ordenación y cálculo de riesgo vive en `domain/classroomMetrics.ts` puro.',
      'Todos los tests de dominio y render pasan sin errores.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade exportación de métricas por grupo (`groupAverages`) en `domain/classroomMetrics.ts` sin añadir ningún branch condicional a los componentes.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    seniorDiffs: [
      {
        id: 'diff-4-1',
        file: 'domain/classroomMetrics.ts',
        title: 'Extraer cálculo de riesgo y ordenación fuera del componente',
        beforeSnippet: `useEffect(() => {\n  const avg = visible.reduce((acc, s) => acc + s.score, 0) / visible.length;\n  setSummary({ avg, atRiskCount });\n}, [students, groupFilter]);`,
        afterSnippet: `export function summarizeClassroom(students: readonly StudentRecord[]) {\n  const total = students.length;\n  const avg = total ? Math.round(students.reduce((a, s) => a + s.score, 0) / total) : 0;\n  return { total, avg, atRisk: students.filter((s) => s.score < 50).length };\n}`,
        rationale:
          'Eliminar el useEffect evita un render extra innecesario y permite testear la lógica de aula en aislamiento puro en domain/ sin montar React.',
      },
      {
        id: 'diff-4-2',
        file: 'components/ClassroomDashboard.tsx',
        title: 'Separar fila presentacional y reducir complejidad ciclomática <= 6',
        beforeSnippet: `if (sortBy === 'score') { ... } else if (sortBy === 'name') { ... } // dentro del JSX`,
        afterSnippet: `const filtered = useMemo(() => filterAndSortStudents(students, filter), [students, filter]);`,
        rationale:
          'Los componentes .tsx quedan por debajo de 65 líneas y delegan las decisiones de orden/filtrado a funciones puras tipadas.',
      },
    ],
    starterFiles: {
      'types.ts': `export type ClassroomGroup = 'ALL' | '5A' | '5B';
export type SortField = 'score' | 'name';

export interface StudentRecord {
  readonly id: string;
  readonly name: string;
  readonly group: '5A' | '5B';
  readonly score: number;
  readonly completedUnits: number;
}
`,
      'components/ClassroomProgressGodComponent.tsx': `import React, { useEffect, useState } from 'react';
import type { ClassroomGroup, SortField, StudentRecord } from '../types';

const INITIAL_STUDENTS: StudentRecord[] = [
  { id: 's1', name: 'Lucía', group: '5A', score: 92, completedUnits: 8 },
  { id: 's2', name: 'Marc', group: '5A', score: 42, completedUnits: 3 },
  { id: 's3', name: 'Nadia', group: '5B', score: 78, completedUnits: 6 },
  { id: 's4', name: 'Iker', group: '5B', score: 35, completedUnits: 2 },
  { id: 's5', name: 'Sofía', group: '5A', score: 64, completedUnits: 5 },
  { id: 's6', name: 'Hugo', group: '5B', score: 85, completedUnits: 7 },
];

export const ClassroomProgressGodComponent: React.FC = () => {
  const [students, setStudents] = useState<StudentRecord[]>(INITIAL_STUDENTS);
  const [groupFilter, setGroupFilter] = useState<ClassroomGroup>('ALL');
  const [search, setSearch] = useState<string>('');
  const [onlyRisk, setOnlyRisk] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortField>('score');
  const [visibleStudents, setVisibleStudents] = useState<StudentRecord[]>(INITIAL_STUDENTS);
  const [avgScore, setAvgScore] = useState<number>(0);
  const [riskCount, setRiskCount] = useState<number>(0);
  const [statusBanner, setStatusBanner] = useState<string>('Normal');

  // ANTI-PATRÓN: useEffect para sincronizar estado derivado
  useEffect(() => {
    const next: StudentRecord[] = [];
    for (let i = 0; i < students.length; i += 1) {
      const st = students[i];
      if (groupFilter !== 'ALL' && st.group !== groupFilter) {
        continue;
      }
      if (onlyRisk && st.score >= 50) {
        continue;
      }
      if (search.trim() !== '') {
        if (!st.name.toLowerCase().includes(search.trim().toLowerCase())) {
          continue;
        }
      }
      next.push(st);
    }

    next.sort((a, b) => {
      if (sortBy === 'score') {
        return b.score - a.score;
      }
      return a.name.localeCompare(b.name);
    });

    let sum = 0;
    let atRisk = 0;
    for (let j = 0; j < next.length; j += 1) {
      sum += next[j].score;
      if (next[j].score < 50) {
        atRisk += 1;
      }
    }
    const avg = next.length > 0 ? Math.round(sum / next.length) : 0;

    setVisibleStudents(next);
    setAvgScore(avg);
    setRiskCount(atRisk);
    if (atRisk >= 2) {
      setStatusBanner('Atención requerida');
    } else if (avg >= 80) {
      setStatusBanner('Clase destacada');
    } else {
      setStatusBanner('Progreso estable');
    }
  }, [students, groupFilter, search, onlyRisk, sortBy]);

  const handleBoostLowest = () => {
    setStudents((prev) =>
      prev.map((item) => {
        if (item.score < 50) {
          return {
            ...item,
            score: Math.min(100, item.score + 15),
          };
        }
        return item;
      })
    );
  };

  const handleReset = () => {
    setStudents(INITIAL_STUDENTS);
    setGroupFilter('ALL');
    setSearch('');
    setOnlyRisk(false);
    setSortBy('score');
  };

  const renderBadge = (score: number, units: number) => {
    if (score >= 85 && units >= 7) {
      return 'Excelente';
    }
    if (score >= 70 && units >= 5) {
      return 'Notable';
    }
    if (score >= 50) {
      return 'Aprobado';
    }
    return 'Refuerzo';
  };

  return (
    <section aria-label="Panel del aula monolítico">
      <header>
        <h2>Progreso del Aula</h2>
        <p data-testid="classroom-summary">
          Media: {avgScore}% · Riesgo: {riskCount} · Estado: {statusBanner}
        </p>
      </header>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <button type="button" onClick={() => setGroupFilter('ALL')}>
          Todos
        </button>
        <button type="button" onClick={() => setGroupFilter('5A')}>
          Grupo 5A
        </button>
        <button type="button" onClick={() => setGroupFilter('5B')}>
          Grupo 5B
        </button>
        <button type="button" onClick={() => setOnlyRisk((v) => !v)}>
          {onlyRisk ? 'Ver todos' : 'Solo riesgo'}
        </button>
        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'score' ? 'name' : 'score'))}
        >
          Orden: {sortBy}
        </button>
        <button type="button" onClick={handleBoostLowest}>
          Reforzar grupo
        </button>
        <button type="button" onClick={handleReset}>
          Reiniciar
        </button>
      </div>

      <div style={{ marginBottom: '10px' }}>
        <label htmlFor="student-search">Buscar alumno</label>
        <input
          id="student-search"
          aria-label="Buscar alumno"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nombre..."
        />
      </div>

      <table>
        <thead>
          <tr>
            <th>Alumno</th>
            <th>Grupo</th>
            <th>Nota</th>
            <th>Unidades</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {visibleStudents.length === 0 ? (
            <tr>
              <td colSpan={5}>Sin alumnos que coincidan con el filtro.</td>
            </tr>
          ) : (
            visibleStudents.map((st) => (
              <tr key={st.id} data-testid={'row-' + st.id}>
                <td>{st.name}</td>
                <td>{st.group}</td>
                <td>{st.score}%</td>
                <td>{st.completedUnits}</td>
                <td>{renderBadge(st.score, st.completedUnits)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <footer style={{ marginTop: '12px', fontSize: '12px' }}>
        <span>Mostrando {visibleStudents.length} alumnos</span>
        <span> · </span>
        <span>Total cohorte: {students.length}</span>
      </footer>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { ClassroomProgressGodComponent } from './components/ClassroomProgressGodComponent';

export default function App() {
  return <ClassroomProgressGodComponent />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import App from './App';

describe('Refactoring ClassroomDashboard', () => {
  it('calcula media y conteo de alumnos en riesgo y filtra por grupo', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Media: 66%');
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 2');
    fireEvent.click(view.getByText('Grupo 5A'));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 1');
  });

  it('refuerza al alumnado en riesgo y actualiza el resumen', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 25));
    fireEvent.click(view.getByText('Reforzar grupo'));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 1');
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type ClassroomGroup = 'ALL' | '5A' | '5B';
export type SortField = 'score' | 'name';

export interface StudentRecord {
  readonly id: string;
  readonly name: string;
  readonly group: '5A' | '5B';
  readonly score: number;
  readonly completedUnits: number;
}

export interface ClassroomFilter {
  readonly group: ClassroomGroup;
  readonly search: string;
  readonly onlyRisk: boolean;
  readonly sortBy: SortField;
}

export interface ClassroomSummary {
  readonly avgScore: number;
  readonly riskCount: number;
  readonly banner: string;
}
`,
      'domain/classroomMetrics.ts': `import type { ClassroomFilter, ClassroomSummary, StudentRecord } from '../types';

export function filterAndSortStudents(
  students: readonly StudentRecord[],
  filter: ClassroomFilter
): StudentRecord[] {
  const query = filter.search.trim().toLowerCase();
  const filtered = students.filter((st) => {
    if (filter.group !== 'ALL' && st.group !== filter.group) return false;
    if (filter.onlyRisk && st.score >= 50) return false;
    if (query && !st.name.toLowerCase().includes(query)) return false;
    return true;
  });

  return [...filtered].sort((a, b) =>
    filter.sortBy === 'score' ? b.score - a.score : a.name.localeCompare(b.name)
  );
}

export function summarizeClassroom(students: readonly StudentRecord[]): ClassroomSummary {
  if (students.length === 0) {
    return { avgScore: 0, riskCount: 0, banner: 'Progreso estable' };
  }
  const sum = students.reduce((acc, st) => acc + st.score, 0);
  const avgScore = Math.round(sum / students.length);
  const riskCount = students.filter((st) => st.score < 50).length;
  const banner =
    riskCount >= 2
      ? 'Atención requerida'
      : avgScore >= 80
        ? 'Clase destacada'
        : 'Progreso estable';
  return { avgScore, riskCount, banner };
}

export function applyRiskBoost(students: readonly StudentRecord[]): StudentRecord[] {
  return students.map((st) =>
    st.score < 50 ? { ...st, score: Math.min(100, st.score + 15) } : st
  );
}

export function getStudentBadge(score: number, units: number): string {
  if (score >= 85 && units >= 7) return 'Excelente';
  if (score >= 70 && units >= 5) return 'Notable';
  return score >= 50 ? 'Aprobado' : 'Refuerzo';
}
`,
      'hooks/useClassroomBoard.ts': `import { useCallback, useMemo, useState } from 'react';
import type { ClassroomFilter, ClassroomGroup, StudentRecord } from '../types';
import {
  applyRiskBoost,
  filterAndSortStudents,
  summarizeClassroom,
} from '../domain/classroomMetrics';

const INITIAL_STUDENTS: readonly StudentRecord[] = [
  { id: 's1', name: 'Lucía', group: '5A', score: 92, completedUnits: 8 },
  { id: 's2', name: 'Marc', group: '5A', score: 42, completedUnits: 3 },
  { id: 's3', name: 'Nadia', group: '5B', score: 78, completedUnits: 6 },
  { id: 's4', name: 'Iker', group: '5B', score: 35, completedUnits: 2 },
  { id: 's5', name: 'Sofía', group: '5A', score: 64, completedUnits: 5 },
  { id: 's6', name: 'Hugo', group: '5B', score: 85, completedUnits: 7 },
];

const DEFAULT_FILTER: ClassroomFilter = {
  group: 'ALL',
  search: '',
  onlyRisk: false,
  sortBy: 'score',
};

export function useClassroomBoard() {
  const [students, setStudents] = useState<readonly StudentRecord[]>(INITIAL_STUDENTS);
  const [filter, setFilter] = useState<ClassroomFilter>(DEFAULT_FILTER);

  const visibleStudents = useMemo(
    () => filterAndSortStudents(students, filter),
    [students, filter]
  );

  const summary = useMemo(() => summarizeClassroom(visibleStudents), [visibleStudents]);

  const setGroup = useCallback((group: ClassroomGroup) => {
    setFilter((f) => ({ ...f, group }));
  }, []);

  const setSearch = useCallback((search: string) => {
    setFilter((f) => ({ ...f, search }));
  }, []);

  const toggleOnlyRisk = useCallback(() => {
    setFilter((f) => ({ ...f, onlyRisk: !f.onlyRisk }));
  }, []);

  const toggleSort = useCallback(() => {
    setFilter((f) => ({ ...f, sortBy: f.sortBy === 'score' ? 'name' : 'score' }));
  }, []);

  const boostRiskStudents = useCallback(() => {
    setStudents((prev) => applyRiskBoost(prev));
  }, []);

  const resetAll = useCallback(() => {
    setStudents(INITIAL_STUDENTS);
    setFilter(DEFAULT_FILTER);
  }, []);

  return {
    totalStudents: students.length,
    visibleStudents,
    summary,
    filter,
    setGroup,
    setSearch,
    toggleOnlyRisk,
    toggleSort,
    boostRiskStudents,
    resetAll,
  };
}
`,
      'components/StudentRow.tsx': `import React from 'react';
import type { StudentRecord } from '../types';
import { getStudentBadge } from '../domain/classroomMetrics';

export const StudentRow: React.FC<{ student: StudentRecord }> = ({ student }) => (
  <tr data-testid={'row-' + student.id}>
    <td>{student.name}</td>
    <td>{student.group}</td>
    <td>{student.score}%</td>
    <td>{student.completedUnits}</td>
    <td>{getStudentBadge(student.score, student.completedUnits)}</td>
  </tr>
);
`,
      'components/ClassroomDashboard.tsx': `import React from 'react';
import { useClassroomBoard } from '../hooks/useClassroomBoard';
import { StudentRow } from './StudentRow';

export const ClassroomDashboard: React.FC = () => {
  const board = useClassroomBoard();
  return (
    <section aria-label="Panel del aula desacoplado">
      <header>
        <h2>Progreso del Aula</h2>
        <p data-testid="classroom-summary">
          Media: {board.summary.avgScore}% · Riesgo: {board.summary.riskCount} · Estado:{' '}
          {board.summary.banner}
        </p>
      </header>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
        <button type="button" onClick={() => board.setGroup('ALL')}>Todos</button>
        <button type="button" onClick={() => board.setGroup('5A')}>Grupo 5A</button>
        <button type="button" onClick={() => board.setGroup('5B')}>Grupo 5B</button>
        <button type="button" onClick={board.toggleOnlyRisk}>
          {board.filter.onlyRisk ? 'Ver todos' : 'Solo riesgo'}
        </button>
        <button type="button" onClick={board.toggleSort}>Orden: {board.filter.sortBy}</button>
        <button type="button" onClick={board.boostRiskStudents}>Reforzar grupo</button>
        <button type="button" onClick={board.resetAll}>Reiniciar</button>
      </div>
      <div style={{ marginBottom: '10px' }}>
        <label htmlFor="student-search">Buscar alumno</label>
        <input
          id="student-search"
          aria-label="Buscar alumno"
          value={board.filter.search}
          onChange={(e) => board.setSearch(e.target.value)}
        />
      </div>
      <table>
        <thead>
          <tr><th>Alumno</th><th>Grupo</th><th>Nota</th><th>Unidades</th><th>Estado</th></tr>
        </thead>
        <tbody>
          {board.visibleStudents.map((st) => (
            <StudentRow key={st.id} student={st} />
          ))}
        </tbody>
      </table>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { ClassroomDashboard } from './components/ClassroomDashboard';

export default function App() {
  return <ClassroomDashboard />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import App from './App';

describe('Refactoring ClassroomDashboard', () => {
  it('calcula media y conteo de alumnos en riesgo y filtra por grupo', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Media: 66%');
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 2');
    fireEvent.click(view.getByText('Grupo 5A'));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 1');
  });

  it('refuerza al alumnado en riesgo y actualiza el resumen', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 25));
    fireEvent.click(view.getByText('Reforzar grupo'));
    await new Promise((r) => setTimeout(r, 25));
    expect(view.getByTestId('classroom-summary').textContent).toContain('Riesgo: 1');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect, deepFreeze } from '@lab/test';
import { filterAndSortStudents, summarizeClassroom } from './domain/classroomMetrics';

describe('Hidden suite: Métricas puras extraídas del God Component', () => {
  it('resume aula vacía y aula destacada sin mutar fixtures', () => {
    expect(summarizeClassroom([])).toEqual({
      avgScore: 0,
      riskCount: 0,
      banner: 'Progreso estable',
    });
    const frozen = deepFreeze([
      { id: '1', name: 'Ana', group: '5A' as const, score: 88, completedUnits: 8 },
      { id: '2', name: 'Leo', group: '5B' as const, score: 40, completedUnits: 3 },
    ]);
    const filtered = filterAndSortStudents(frozen, {
      group: '5A',
      search: '',
      onlyRisk: false,
      sortBy: 'name',
    });
    expect(filtered).toHaveLength(1);
    expect(summarizeClassroom(filtered).banner).toBe('Clase destacada');
  });
});
`,
    rubric: [
      { id: 'r4-extract', label: 'Extracción de lógica pura a domain/classroomMetrics.ts', weight: 35 },
      { id: 'r4-effect', label: 'Eliminación de useEffect para estado derivado', weight: 30 },
      { id: 'r4-size', label: 'Componentes <= 130 líneas y complejidad <= 6', weight: 20 },
      { id: 'r4-types', label: 'Cero any explícito', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q4-1',
        question: '¿Qué dos problemas reales introducía el `useEffect` de ClassroomProgressGodComponent?',
        keyPoints: ['Doble renderizado en cascada (stale frame antes del commit)', 'Acoplamiento de reglas de negocio al ciclo de vida del DOM'],
        sampleAnswer: 'Primero pintaba valores obsoletos y luego disparaba otro setState en el efecto causando 2 renders. Además impedía probar métricas del aula sin montar DOM.',
      },
      {
        id: 'q4-2',
        question: '¿Por qué limitar un .tsx a <130 líneas y complejidad <=6 mejora la velocidad de un equipo en entrevista y producción?',
        keyPoints: ['Testabilidad determinista en domain/', 'Aislamiento de re-renders en filas', 'Code reviews legibles en 2 minutos'],
        sampleAnswer: 'Un .tsx puramente declarativo se lee de arriba abajo sin ramificaciones anidadas, mientras las invariantes críticas se validan en tests unitarios rápidos de domain/.',
      },
    ],
  },

  // =========================================================================
  // 5. [Medium — Bug Hunting] Race conditions y stale closures con AbortController
  // =========================================================================
  {
    id: 'race-condition-abort-controller',
    number: 5,
    title: 'Race Conditions & Stale Closures con AbortController',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 30,
    readingSeconds: 50,
    competencies: ['asincronia', 'testing', 'tsEstricto'],
    summary:
      'Repara una carrera asíncrona al cambiar rápido entre temas (Fracciones -> Álgebra bajo red 3G simulada) y un stale closure en el contador de sesiones.',
    brief:
      'Al cambiar de "Fracciones" (220ms) a "Álgebra" (90ms), la respuesta lenta de Fracciones sobrescribe la vista de Álgebra cuando llega más tarde. Además, el contador de ticks usa `setCount(count + 1)` dentro de un `setInterval` con dependencias vacías. Corrige `hooks/useActivityLoader.ts` con `AbortController` + actualización funcional.',
    acceptanceCriteria: [
      'Cada cambio de tema cancela la petición anterior con `controller.abort()`.',
      'Al desmontar el componente, el `AbortController` activo se aborta sin fugas de memoria.',
      'Errores `AbortError` son ignorados silenciosamente sin mostrarse como error de red.',
      'Bajo red lenta (Modo Red = 3G Lento), cambiar rápido Fracciones -> Álgebra muestra siempre Álgebra.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade caché en memoria por `topic` con botón de Reintentar manual tras error HTTP 500.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'types.ts': `export type TopicKey = 'fracciones' | 'algebra' | 'geometria';

export interface ActivityPayload {
  readonly id: TopicKey;
  readonly title: string;
  readonly difficulty: number;
  readonly items: readonly string[];
}
`,
      'hooks/useActivityLoader.ts': `import { useEffect, useState } from 'react';
import type { ActivityPayload, TopicKey } from '../types';

export function useActivityLoader(topic: TopicKey) {
  const [activity, setActivity] = useState<ActivityPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [ticks, setTicks] = useState<number>(0);

  // BUG 1: Sin AbortController ni limpieza -> Race condition cuando la 1ª respuesta tarda más que la 2ª
  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch('/api/lab/activities?topic=' + encodeURIComponent(topic))
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json() as Promise<ActivityPayload>;
      })
      .then((data) => {
        setActivity(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Error de red');
        setLoading(false);
      });
  }, [topic]);

  // BUG 2: Stale closure sobre ticks
  const incrementTickTwice = () => {
    setTicks(ticks + 1);
    setTicks(ticks + 1);
  };

  return { activity, loading, error, ticks, incrementTickTwice };
}
`,
      'components/ActivitySelector.tsx': `import React, { useState } from 'react';
import type { TopicKey } from '../types';
import { useActivityLoader } from '../hooks/useActivityLoader';

export const ActivitySelector: React.FC = () => {
  const [topic, setTopic] = useState<TopicKey>('fracciones');
  const { activity, loading, error, ticks, incrementTickTwice } = useActivityLoader(topic);

  return (
    <section>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={() => setTopic('fracciones')}>Fracciones</button>
        <button type="button" onClick={() => setTopic('algebra')}>Álgebra</button>
        <button type="button" onClick={() => setTopic('geometria')}>Geometría</button>
        <button type="button" onClick={incrementTickTwice}>+2 Ticks ({ticks})</button>
      </div>
      {loading && <div data-testid="loading-state">Cargando...</div>}
      {error && <div role="alert">{error}</div>}
      {activity && (
        <div data-testid="active-activity">
          <h3>{activity.title}</h3>
          <span data-testid="active-topic-id">{activity.id}</span>
        </div>
      )}
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { ActivitySelector } from './components/ActivitySelector';

export default function App() {
  return (
    <main>
      <h2>Selector de Actividades (Async)</h2>
      <ActivitySelector />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import App from './App';

describe('Race conditions con AbortController y stale closures', () => {
  it('aborta la petición obsoleta al cambiar rápido de Fracciones a Álgebra', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 15));
    fireEvent.click(view.getByText('Álgebra'));
    await waitFor(() => {
      expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');
    }, { timeout: 900 });
    // Esperar más tiempo para confirmar que la petición lenta de fracciones no sobrescribe
    await new Promise((r) => setTimeout(r, 280));
    expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');
  });

  it('incrementa correctamente usando updater funcional sin stale closure', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('+2 Ticks (0)'));
    await waitFor(() => {
      expect(view.getByText('+2 Ticks (2)')).toBeTruthy();
    });
  });
});
`,
    },
    referenceSolutionFiles: {
      'types.ts': `export type TopicKey = 'fracciones' | 'algebra' | 'geometria';

export interface ActivityPayload {
  readonly id: TopicKey;
  readonly title: string;
  readonly difficulty: number;
  readonly items: readonly string[];
}
`,
      'hooks/useActivityLoader.ts': `import { useCallback, useEffect, useState } from 'react';
import type { ActivityPayload, TopicKey } from '../types';

export function useActivityLoader(topic: TopicKey) {
  const [activity, setActivity] = useState<ActivityPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [ticks, setTicks] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);

    fetch('/api/lab/activities?topic=' + encodeURIComponent(topic), {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json() as Promise<ActivityPayload>;
      })
      .then((data) => {
        if (!active || controller.signal.aborted) return;
        setActivity(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Error de red');
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [topic]);

  const incrementTickTwice = useCallback(() => {
    setTicks((prev) => prev + 1);
    setTicks((prev) => prev + 1);
  }, []);

  return { activity, loading, error, ticks, incrementTickTwice };
}
`,
      'components/ActivitySelector.tsx': `import React, { useState } from 'react';
import type { TopicKey } from '../types';
import { useActivityLoader } from '../hooks/useActivityLoader';

export const ActivitySelector: React.FC = () => {
  const [topic, setTopic] = useState<TopicKey>('fracciones');
  const { activity, loading, error, ticks, incrementTickTwice } = useActivityLoader(topic);

  return (
    <section>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={() => setTopic('fracciones')}>Fracciones</button>
        <button type="button" onClick={() => setTopic('algebra')}>Álgebra</button>
        <button type="button" onClick={() => setTopic('geometria')}>Geometría</button>
        <button type="button" onClick={incrementTickTwice}>+2 Ticks ({ticks})</button>
      </div>
      {loading && <div data-testid="loading-state">Cargando...</div>}
      {error && <div role="alert">{error}</div>}
      {activity && (
        <div data-testid="active-activity">
          <h3>{activity.title}</h3>
          <span data-testid="active-topic-id">{activity.id}</span>
        </div>
      )}
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { ActivitySelector } from './components/ActivitySelector';

export default function App() {
  return (
    <main>
      <h2>Selector de Actividades (Async)</h2>
      <ActivitySelector />
    </main>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import App from './App';

describe('Race conditions con AbortController y stale closures', () => {
  it('aborta la petición obsoleta al cambiar rápido de Fracciones a Álgebra', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 15));
    fireEvent.click(view.getByText('Álgebra'));
    await waitFor(() => {
      expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');
    }, { timeout: 900 });
    await new Promise((r) => setTimeout(r, 280));
    expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');
  });

  it('incrementa correctamente usando updater funcional sin stale closure', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('+2 Ticks (0)'));
    await waitFor(() => {
      expect(view.getByText('+2 Ticks (2)')).toBeTruthy();
    });
  });
});
`,
    },
    bugsDocumented: [
      { id: 'b5-1', file: 'hooks/useActivityLoader.ts', description: 'fetch sin AbortController ni señal de cancelación' },
      { id: 'b5-2', file: 'hooks/useActivityLoader.ts', description: 'Falta cleanup en useEffect permitiendo sobrescritura out-of-order' },
      { id: 'b5-3', file: 'hooks/useActivityLoader.ts', description: 'Stale closure en incrementTickTwice llamando setTicks(ticks + 1)' },
      { id: 'b5-4', file: 'hooks/useActivityLoader.ts', description: 'No filtra AbortError y deja estado error inconsistente al abortar' },
    ],
    hiddenTests: `import React from 'react';
import { describe, it, expect, render, fireEvent, waitFor } from '@lab/test';
import App from './App';

describe('Hidden suite: Cancelación múltiple y ticks acumulados', () => {
  it('cambia rápido Geometría -> Álgebra y suma +4 ticks acumulados', async () => {
    const view = render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 15));
    fireEvent.click(view.getByText('Geometría'));
    fireEvent.click(view.getByText('Álgebra'));
    await waitFor(() => {
      expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');
    }, { timeout: 900 });
    await new Promise((r) => setTimeout(r, 260));
    expect(view.getByTestId('active-topic-id').textContent).toBe('algebra');

    fireEvent.click(view.getByText('+2 Ticks (0)'));
    await waitFor(() => {
      expect(view.getByText('+2 Ticks (2)')).toBeTruthy();
    });
    fireEvent.click(view.getByText('+2 Ticks (2)'));
    await waitFor(() => {
      expect(view.getByText('+2 Ticks (4)')).toBeTruthy();
    });
  });
});
`,
    rubric: [
      { id: 'r5-abort', label: 'AbortController en fetch + cleanup del efecto', weight: 40 },
      { id: 'r5-err', label: 'Manejo limpio de AbortError sin falso banner', weight: 25 },
      { id: 'r5-updater', label: 'Updater funcional setTicks(prev => prev + 1)', weight: 20 },
      { id: 'r5-arch', label: 'Separación hook/componente y tipado estricto', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q5-1',
        question: '¿Basta una variable booleana `cancelled = true` en el cleanup sin `AbortController`?',
        keyPoints: ['cancelled evita setState, pero NO libera conexión HTTP/socket del navegador', 'AbortController ahorra ancho de banda y cancela descargas reales'],
        sampleAnswer: 'Una bandera boolean evita el race condition en UI, pero deja el fetch en vuelo consumiendo conexiones (límite de 6 por dominio). AbortController cancela la petición de red real.',
      },
      {
        id: 'q5-2',
        question: '¿Cómo interactúa StrictMode de React 19 con tu `useEffect` cuando montas componentes en desarrollo?',
        keyPoints: ['Monta -> Desmonta (cleanup aborta 1ª petición) -> Remonta (2ª petición limpia)', 'Tests y producción sin fugas ni doble suscripción'],
        sampleAnswer: 'En StrictMode React ejecuta efecto y cleanup inmediatamente; al abortar el primer fetch en cleanup, garantizamos que sólo el segundo montaje válido actualiza estado.',
      },
    ],
  },
];
