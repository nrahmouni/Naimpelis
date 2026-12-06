export interface IdeDiagnostic {
  line: number;
  col: number;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  hint?: string;
}

export interface IdeKeyStrokeResult {
  handled: boolean;
  nextCode: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
}

export interface IdeDiffHunk {
  kind: 'add' | 'remove' | 'context';
  line: string;
  lineNo: number;
}

export interface IdeDiffSummary {
  modified: boolean;
  addedLines: number;
  removedLines: number;
  hunks: IdeDiffHunk[];
}

const PAIRS: Record<string, string> = {
  '{': '}',
  '(': ')',
  '[': ']',
  '"': '"',
  "'": "'",
  '`': '`',
};

const CLOSERS = new Set(['}', ')', ']', '"', "'", '`']);

function getLineStartIndex(code: string, pos: number): number {
  const idx = code.lastIndexOf('\n', Math.max(0, pos - 1));
  return idx === -1 ? 0 : idx + 1;
}

function getLineEndIndex(code: string, pos: number): number {
  const idx = code.indexOf('\n', pos);
  return idx === -1 ? code.length : idx;
}

function getIndentOfLine(line: string): string {
  const match = line.match(/^[ \t]*/);
  return match ? match[0] : '';
}

function shouldIncreaseIndentAfter(beforeCursorOnLine: string): boolean {
  const trimmed = beforeCursorOnLine.trimEnd();
  if (!trimmed) return false;
  if (trimmed.endsWith('{') || trimmed.endsWith('(') || trimmed.endsWith('[') || trimmed.endsWith('=>')) {
    return true;
  }
  // Opening JSX element without immediate closing on the same line (e.g. <div> or <Card className="x">)
  if (/<[A-Za-z][A-Za-z0-9_.]*(?:\s+[^>]*)?>$/.test(trimmed) && !trimmed.endsWith('/>') && !trimmed.startsWith('</')) {
    return true;
  }
  return false;
}

export function computeCursorLineCol(code: string, selectionStart: number): { line: number; col: number } {
  const clamped = Math.max(0, Math.min(code.length, selectionStart));
  const prefix = code.slice(0, clamped);
  const lines = prefix.split('\n');
  return {
    line: lines.length,
    col: (lines[lines.length - 1]?.length ?? 0) + 1,
  };
}

export function applyIdeKeyStroke(
  code: string,
  selectionStart: number,
  selectionEnd: number,
  key: string,
  shiftKey = false
): IdeKeyStrokeResult {
  const start = Math.max(0, Math.min(code.length, selectionStart));
  const end = Math.max(start, Math.min(code.length, selectionEnd));

  if (key === 'Tab') {
    const lineStart = getLineStartIndex(code, start);
    const hasMultiline = code.slice(start, end).includes('\n') || shiftKey;

    if (hasMultiline) {
      const lineEnd = getLineEndIndex(code, end);
      const block = code.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      let firstLineDelta = 0;
      let totalDelta = 0;

      const updatedLines = lines.map((ln, idx) => {
        if (shiftKey) {
          let removed = 0;
          if (ln.startsWith('  ')) removed = 2;
          else if (ln.startsWith(' ') || ln.startsWith('\t')) removed = 1;
          if (idx === 0) firstLineDelta = -removed;
          totalDelta -= removed;
          return ln.slice(removed);
        }
        if (idx === 0) firstLineDelta = 2;
        totalDelta += 2;
        return `  ${ln}`;
      });

      const nextBlock = updatedLines.join('\n');
      const nextCode = code.slice(0, lineStart) + nextBlock + code.slice(lineEnd);
      const nextStart = Math.max(lineStart, start + firstLineDelta);
      const nextEnd = Math.max(nextStart, end + totalDelta);
      return {
        handled: true,
        nextCode,
        nextSelectionStart: nextStart,
        nextSelectionEnd: nextEnd,
      };
    }

    const nextCode = code.slice(0, start) + '  ' + code.slice(end);
    return {
      handled: true,
      nextCode,
      nextSelectionStart: start + 2,
      nextSelectionEnd: start + 2,
    };
  }

  if (key === 'Enter') {
    const lineStart = getLineStartIndex(code, start);
    const currentLinePrefix = code.slice(lineStart, start);
    const currentIndent = getIndentOfLine(currentLinePrefix);
    const trimmedBefore = currentLinePrefix.trimEnd();
    const charBefore = trimmedBefore.slice(-1);
    const charAfter = code.slice(end).trimStart().slice(0, 1);

    const isMatchingBraces =
      (charBefore === '{' && code[end] === '}') ||
      (charBefore === '(' && code[end] === ')') ||
      (charBefore === '[' && code[end] === ']');

    if (isMatchingBraces) {
      const innerIndent = `${currentIndent}  `;
      const insertion = `\n${innerIndent}\n${currentIndent}`;
      const nextCode = code.slice(0, start) + insertion + code.slice(end);
      const caret = start + 1 + innerIndent.length;
      return {
        handled: true,
        nextCode,
        nextSelectionStart: caret,
        nextSelectionEnd: caret,
      };
    }

    const extraIndent =
      shouldIncreaseIndentAfter(currentLinePrefix) ||
      (charBefore === '>' && charAfter === '<')
        ? '  '
        : '';
    const insertion = `\n${currentIndent}${extraIndent}`;
    const nextCode = code.slice(0, start) + insertion + code.slice(end);
    const caret = start + insertion.length;
    return {
      handled: true,
      nextCode,
      nextSelectionStart: caret,
      nextSelectionEnd: caret,
    };
  }

  if (key === '}' || key === ')' || key === ']') {
    // Skip over matching closer if already present right at cursor
    if (start === end && code[start] === key) {
      return {
        handled: true,
        nextCode: code,
        nextSelectionStart: start + 1,
        nextSelectionEnd: start + 1,
      };
    }

    // Smart outdent on '}' when line before cursor only has whitespace
    if (key === '}' && start === end) {
      const lineStart = getLineStartIndex(code, start);
      const prefix = code.slice(lineStart, start);
      if (/^[ ]{2,}$/.test(prefix)) {
        const nextPrefix = prefix.slice(0, prefix.length - 2);
        const nextCode = code.slice(0, lineStart) + nextPrefix + '}' + code.slice(end);
        const caret = lineStart + nextPrefix.length + 1;
        return {
          handled: true,
          nextCode,
          nextSelectionStart: caret,
          nextSelectionEnd: caret,
        };
      }
    }
  }

  if (start === end && PAIRS[key]) {
    const closer = PAIRS[key]!;
    // Quote skip if typing same quote already right at cursor
    if ((key === '"' || key === "'" || key === '`') && code[start] === key) {
      return {
        handled: true,
        nextCode: code,
        nextSelectionStart: start + 1,
        nextSelectionEnd: start + 1,
      };
    }
    const prevChar = start > 0 ? code[start - 1]! : '';
    const nextChar = code[start] || '';
    const nextAllowsAutoClose = nextChar === '' || /[\s)\]},;:]/.test(nextChar);
    const isQuote = key === '"' || key === "'" || key === '`';
    const prevAllowsQuote = prevChar === '' || /[\s(\[{=:,+]/.test(prevChar);

    if (nextAllowsAutoClose && (!isQuote || prevAllowsQuote)) {
      const nextCode = code.slice(0, start) + key + closer + code.slice(end);
      return {
        handled: true,
        nextCode,
        nextSelectionStart: start + 1,
        nextSelectionEnd: start + 1,
      };
    }
  }

  if (key === 'Backspace' && start === end && start > 0) {
    const prev = code[start - 1]!;
    const next = code[start] || '';
    if (PAIRS[prev] && PAIRS[prev] === next && CLOSERS.has(next)) {
      const nextCode = code.slice(0, start - 1) + code.slice(start + 1);
      return {
        handled: true,
        nextCode,
        nextSelectionStart: start - 1,
        nextSelectionEnd: start - 1,
      };
    }
  }

  return {
    handled: false,
    nextCode: code,
    nextSelectionStart: start,
    nextSelectionEnd: end,
  };
}

export function formatBasicIndentation(code: string): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let depth = 0;
  const formatted: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      formatted.push('');
      continue;
    }

    const startsClosing =
      trimmed.startsWith('}') ||
      trimmed.startsWith(')') ||
      trimmed.startsWith(']') ||
      trimmed.startsWith('</');

    if (startsClosing) {
      depth = Math.max(0, depth - 1);
    }

    formatted.push(`${'  '.repeat(depth)}${trimmed}`);

    const opens = (trimmed.match(/[{([](?![^]*[})\]])/g) || []).length;
    const netBraces =
      (trimmed.match(/\{/g) || []).length - (trimmed.match(/\}/g) || []).length;
    const opensJsx =
      /^<[A-Za-z][A-Za-z0-9_.]*(?:\s+[^>]*)?>$/.test(trimmed) &&
      !trimmed.endsWith('/>') &&
      !trimmed.startsWith('</');

    if (netBraces > 0 || opensJsx || (opens > 0 && !startsClosing && trimmed.endsWith('('))) {
      depth += 1;
    } else if (!startsClosing && netBraces < 0) {
      depth = Math.max(0, depth + netBraces);
    }
  }

  return formatted.join('\n');
}

const HOOK_RE = /\b(useState|useEffect|useMemo|useCallback|useReducer|useRef|useContext|useId|useSyncExternalStore)\s*\(/;

export function analyzeTypeScriptReactCode(code: string, filename = 'App.tsx'): IdeDiagnostic[] {
  const diagnostics: IdeDiagnostic[] = [];
  const isTest = filename.endsWith('.test.ts') || filename.endsWith('.test.tsx');

  // 1. Lexical scan for unmatched brackets/braces/parens and strings/comments tracking
  const stack: Array<{ ch: string; line: number; col: number }> = [];
  const matchingOpen: Record<string, string> = { '}': '{', ')': '(', ']': '[' };
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inBlockComment = false;
  let line = 1;
  let col = 1;

  const lines = code.split('\n');

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i]!;
    const next = code[i + 1] || '';

    if (ch === '\n') {
      inSingle = false;
      inDouble = false;
      line += 1;
      col = 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
        col += 2;
        continue;
      }
      col += 1;
      continue;
    }

    if (!inSingle && !inDouble && !inTemplate) {
      if (ch === '/' && next === '/') {
        // Skip to end of line
        while (i + 1 < code.length && code[i + 1] !== '\n') {
          i += 1;
        }
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        col += 2;
        continue;
      }
    }

    if (ch === '\\' && (inSingle || inDouble || inTemplate)) {
      i += 1;
      col += 2;
      continue;
    }

    if (ch === "'" && !inDouble && !inTemplate) {
      inSingle = !inSingle;
      col += 1;
      continue;
    }
    if (ch === '"' && !inSingle && !inTemplate) {
      inDouble = !inDouble;
      col += 1;
      continue;
    }
    if (ch === '`' && !inSingle && !inDouble) {
      inTemplate = !inTemplate;
      col += 1;
      continue;
    }

    if (inSingle || inDouble || inTemplate) {
      col += 1;
      continue;
    }

    if (ch === '{' || ch === '(' || ch === '[') {
      stack.push({ ch, line, col });
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const top = stack[stack.length - 1];
      if (!top || top.ch !== matchingOpen[ch]) {
        diagnostics.push({
          line,
          col,
          severity: 'error',
          code: 'SYNTAX-DELIM',
          message: `Delimitador de cierre inesperado '${ch}' sin su apertura correspondiente.`,
          hint: 'Revisa los pares de llaves, paréntesis o corchetes cercanos.',
        });
      } else {
        stack.pop();
      }
    }

    col += 1;
  }

  for (const unclosed of stack.slice(-3)) {
    diagnostics.push({
      line: unclosed.line,
      col: unclosed.col,
      severity: 'error',
      code: 'SYNTAX-UNCLOSED',
      message: `Falta cerrar '${unclosed.ch}' abierto en línea ${unclosed.line}.`,
      hint: `Añade '${PAIRS[unclosed.ch]}' para completar el bloque.`,
    });
  }

  // 2. Semantic / Rules of Hooks / Angular leakage line-by-line heuristics
  let conditionalBraceDepth = 0;
  let pendingConditionalBrace = false;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx]!;
    const trimmed = raw.trim();
    const ln = idx + 1;

    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) {
      continue;
    }

    // Track if/for/while conditional scopes for Rules of Hooks detection
    if (/^(if|else\s+if|for|while|switch)\s*\(/.test(trimmed)) {
      const opens = (trimmed.match(/\{/g) || []).length;
      const closes = (trimmed.match(/\}/g) || []).length;
      if (opens > closes) {
        conditionalBraceDepth += opens - closes;
      } else if (!trimmed.includes('{')) {
        pendingConditionalBrace = true;
      }
      // Inline one-line conditional with hook: if (x) useState(...)
      if (HOOK_RE.test(trimmed)) {
        diagnostics.push({
          line: ln,
          col: Math.max(1, raw.search(HOOK_RE) + 1),
          severity: 'error',
          code: 'REACT-HOOKS-RULE',
          message: 'Violación de Rules of Hooks: no llames Hooks dentro de condicionales o bucles.',
          hint: 'Mueve el hook al nivel superior del componente y coloca el `if` dentro del efecto o cálculo.',
        });
      }
    } else if (pendingConditionalBrace && trimmed.includes('{')) {
      const opens = (trimmed.match(/\{/g) || []).length;
      const closes = (trimmed.match(/\}/g) || []).length;
      conditionalBraceDepth += Math.max(0, opens - closes);
      pendingConditionalBrace = false;
    } else if (conditionalBraceDepth > 0) {
      if (HOOK_RE.test(trimmed)) {
        diagnostics.push({
          line: ln,
          col: Math.max(1, raw.search(HOOK_RE) + 1),
          severity: 'error',
          code: 'REACT-HOOKS-RULE',
          message: 'Violación de Rules of Hooks: Hook invocado dentro de un bloque condicional o bucle.',
          hint: 'React requiere que los Hooks se llamen siempre en el mismo orden en cada render.',
        });
      }
      const opens = (trimmed.match(/\{/g) || []).length;
      const closes = (trimmed.match(/\}/g) || []).length;
      conditionalBraceDepth = Math.max(0, conditionalBraceDepth + opens - closes);
    }

    // Explicit `any` check (prohibited by AST auditor)
    if (!isTest) {
      const anyMatch = raw.match(/(?::\s*any\b|\bas\s+any\b|<any>)/);
      if (anyMatch && anyMatch.index !== undefined) {
        diagnostics.push({
          line: ln,
          col: anyMatch.index + 1,
          severity: 'error',
          code: 'TS-NO-ANY',
          message: 'Uso explícito de `any` bloqueado por el auditor AST.',
          hint: 'Usa genéricos `<T>`, tipos concretos o `unknown` con type guards.',
        });
      }
    }

    // @ts-ignore / @ts-expect-error check
    const ignoreMatch = raw.match(/@ts-(ignore|expect-error|nocheck)\b/);
    if (ignoreMatch && ignoreMatch.index !== undefined) {
      diagnostics.push({
        line: ln,
        col: ignoreMatch.index + 1,
        severity: 'error',
        code: 'TS-NO-SUPPRESS',
        message: 'Directiva de supresión @ts-ignore / @ts-expect-error prohibida.',
        hint: 'Corrige la definición de tipos en lugar de silenciar al compilador.',
      });
    }

    // Angular syntax leakage warnings
    const ngMatch = raw.match(/(@if\s*\(|@for\s*\(|\[\(ngModel\)\]|@Component\b|@Input\b|@Output\b|@Injectable\b|\*ngIf|\*ngFor)/);
    if (ngMatch && ngMatch.index !== undefined) {
      diagnostics.push({
        line: ln,
        col: ngMatch.index + 1,
        severity: 'warning',
        code: 'ANGULAR-SYNTAX',
        message: `Sintaxis de Angular detectada ('${ngMatch[1]}') dentro de un módulo React.`,
        hint: 'En React usa JSX puro (&& / ternarios / .map() con key) y Props/Hooks.',
      });
    }

    // Direct array mutation heuristics
    if (!isTest && /\b(items|tasks|list|todos|laps|rows|prev)\s*\.\s*(push|splice|reverse|sort)\s*\(/.test(raw)) {
      const mutIdx = raw.search(/\.\s*(push|splice|reverse|sort)\s*\(/);
      diagnostics.push({
        line: ln,
        col: Math.max(1, mutIdx + 1),
        severity: 'warning',
        code: 'REACT-IMMUTABLE',
        message: 'Posible mutación directa de estado/array (push/splice/sort/reverse).',
        hint: 'Usa copias inmutables ([...prev, item], prev.filter(...), [...arr].sort(...)).',
      });
    }
  }

  return diagnostics;
}

export function computeLineDiffSummary(starter: string, current: string): IdeDiffSummary {
  if (starter === current) {
    return { modified: false, addedLines: 0, removedLines: 0, hunks: [] };
  }
  const a = starter.split('\n');
  const b = current.split('\n');
  const maxLen = Math.max(a.length, b.length);
  const hunks: IdeDiffHunk[] = [];
  let addedLines = 0;
  let removedLines = 0;

  for (let i = 0; i < maxLen; i += 1) {
    const oldLn = a[i];
    const newLn = b[i];
    if (oldLn === newLn) continue;
    if (oldLn !== undefined) {
      removedLines += 1;
      hunks.push({ kind: 'remove', line: oldLn, lineNo: i + 1 });
    }
    if (newLn !== undefined) {
      addedLines += 1;
      hunks.push({ kind: 'add', line: newLn, lineNo: i + 1 });
    }
  }

  return {
    modified: addedLines > 0 || removedLines > 0,
    addedLines,
    removedLines,
    hunks: hunks.slice(0, 60),
  };
}
