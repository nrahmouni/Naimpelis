import React, { memo, useCallback, useMemo, useState } from 'react';

interface CodeViewerProps {
  code: string;
  language?: 'typescript' | 'tsx' | 'angular' | 'text' | 'ascii';
  title?: string;
  badge?: string;
  maxHeight?: string;
  showLineNumbers?: boolean;
  className?: string;
}

export interface CodeToken {
  type:
    | 'keyword'
    | 'hook'
    | 'angular'
    | 'string'
    | 'number'
    | 'comment'
    | 'tag'
    | 'type'
    | 'operator'
    | 'text';
  value: string;
}

const KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'import',
  'export',
  'from',
  'default',
  'class',
  'interface',
  'type',
  'extends',
  'implements',
  'new',
  'this',
  'if',
  'else',
  'switch',
  'case',
  'break',
  'try',
  'catch',
  'finally',
  'throw',
  'async',
  'await',
  'typeof',
  'instanceof',
  'as',
  'of',
  'in',
]);

const REACT_HOOKS = new Set([
  'useState',
  'useEffect',
  'useMemo',
  'useCallback',
  'useRef',
  'useContext',
  'useReducer',
  'useId',
  'useSyncExternalStore',
  'createContext',
  'memo',
  'React',
]);

const ANGULAR_TOKENS = new Set([
  '@Component',
  '@Injectable',
  '@Input',
  '@Output',
  'signal',
  'computed',
  'effect',
  'inject',
  'toObservable',
  'ChangeDetectionStrategy',
  'EventEmitter',
  'BehaviorSubject',
  'Observable',
  'Subscription',
  '@if',
  '@for',
  '@switch',
]);

const TYPES = new Set([
  'string',
  'number',
  'boolean',
  'void',
  'null',
  'undefined',
  'any',
  'unknown',
  'never',
  'Promise',
  'Set',
  'Map',
  'Array',
  'Record',
  'ReactNode',
  'React.FC',
  'FormEvent',
  'ChangeEvent',
]);

export function tokenizeCodeLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let i = 0;

  while (i < line.length) {
    // Single line comments
    if (line.slice(i, i + 2) === '//') {
      tokens.push({ type: 'comment', value: line.slice(i) });
      break;
    }

    // Strings: single, double quotes or backticks
    const char = line[i]!;
    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      let str = quote;
      i += 1;
      while (i < line.length && line[i] !== quote) {
        if (line[i] === '\\' && i + 1 < line.length) {
          str += line[i]! + line[i + 1]!;
          i += 2;
        } else {
          str += line[i]!;
          i += 1;
        }
      }
      if (i < line.length) {
        str += quote;
        i += 1;
      }
      tokens.push({ type: 'string', value: str });
      continue;
    }

    // Numbers
    if (/\d/.test(char) && (i === 0 || !/[a-zA-Z_$]/.test(line[i - 1]!))) {
      let num = '';
      while (i < line.length && /[\d.a-fA-FxX]/.test(line[i]!)) {
        num += line[i]!;
        i += 1;
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // JSX or HTML tags: <Component, </Component, <div, etc.
    if (char === '<' && (line[i + 1] === '/' || /[a-zA-Z]/.test(line[i + 1] || ''))) {
      let tag = '<';
      i += 1;
      if (line[i] === '/') {
        tag += '/';
        i += 1;
      }
      while (i < line.length && /[a-zA-Z0-9_.]/.test(line[i]!)) {
        tag += line[i]!;
        i += 1;
      }
      tokens.push({ type: 'tag', value: tag });
      continue;
    }

    // Angular decorators like @Component or symbols
    if (char === '@' && /[a-zA-Z]/.test(line[i + 1] || '')) {
      let dec = '@';
      i += 1;
      while (i < line.length && /[a-zA-Z0-9_]/.test(line[i]!)) {
        dec += line[i]!;
        i += 1;
      }
      tokens.push({ type: 'angular', value: dec });
      continue;
    }

    // Identifiers / Words
    if (/[a-zA-Z_$]/.test(char)) {
      let word = '';
      while (i < line.length && /[a-zA-Z0-9_$]/.test(line[i]!)) {
        word += line[i]!;
        i += 1;
      }

      if (REACT_HOOKS.has(word)) {
        tokens.push({ type: 'hook', value: word });
      } else if (ANGULAR_TOKENS.has(word)) {
        tokens.push({ type: 'angular', value: word });
      } else if (KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (TYPES.has(word)) {
        tokens.push({ type: 'type', value: word });
      } else {
        tokens.push({ type: 'text', value: word });
      }
      continue;
    }

    // Operators & Punctuation
    tokens.push({ type: 'text', value: char });
    i += 1;
  }

  return tokens;
}

export const CodeViewer: React.FC<CodeViewerProps> = memo(
  ({
    code,
    language = 'typescript',
    title,
    badge,
    maxHeight = 'max-h-[500px]',
    showLineNumbers = true,
    className = '',
  }) => {
    const [copied, setCopied] = useState(false);
    const [fontSize, setFontSize] = useState<'xs' | 'sm'>('xs');
    const [showContextToolbar, setShowContextToolbar] = useState(false);

    const lines = useMemo(() => code.split('\n'), [code]);

    const handleCopy = useCallback(async () => {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Fallback
      }
    }, [code]);

    const tokenizedLines = useMemo(() => {
      if (language === 'ascii') return null;
      return lines.map(line => tokenizeCodeLine(line));
    }, [language, lines]);

    return (
      <div
        className={`rl-code-surface rounded-xl border overflow-hidden font-mono shadow-md relative group ${className}`}
        onContextMenu={(e) => {
          // Allow custom fast-action toolbar toggle on right click without breaking default browser menu
          setShowContextToolbar(true);
        }}
      >
        {/* Header Bar */}
        {(title || badge || language) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rl-border)] px-4 py-2 bg-[var(--rl-bg-elevated)] text-xs">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500/80" />
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500/80" />
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
              {title && (
                <span className="ml-2 font-semibold text-[var(--rl-text-primary)]">
                  {title}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {badge && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[var(--rl-accent-soft)] text-[var(--rl-accent-text)] border border-[var(--rl-accent)]">
                  {badge}
                </span>
              )}
              <span className="text-[11px] text-[var(--rl-text-muted)] font-mono">
                {lines.length} líneas
              </span>
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copiar código al portapapeles"
                className="inline-flex items-center gap-1.5 rounded border border-[var(--rl-border)] px-2.5 py-1 text-[11px] font-sans font-medium text-[var(--rl-text-secondary)] hover:text-[var(--rl-text-primary)] hover:bg-[var(--rl-border)] transition-colors"
              >
                {copied ? (
                  <>
                    <span className="text-emerald-400">✓</span> Copiado
                  </>
                ) : (
                  <>
                    <span>📋</span> Copiar
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Floating Quick Action Toolbar (Right-click or Hover) */}
        {showContextToolbar && (
          <div className="absolute top-10 right-4 z-20 flex items-center gap-1 bg-[var(--rl-bg-elevated)] border border-[var(--rl-border-strong)] rounded-lg p-1 shadow-lg text-[11px] animate-fadeIn">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2 py-1 rounded hover:bg-[var(--rl-border)] text-[var(--rl-text-primary)]"
            >
              {copied ? '✓ Copiado' : 'Copiar todo'}
            </button>
            <button
              type="button"
              onClick={() => setFontSize(s => s === 'xs' ? 'sm' : 'xs')}
              className="px-2 py-1 rounded hover:bg-[var(--rl-border)] text-[var(--rl-text-primary)]"
            >
              Zoom {fontSize === 'xs' ? 'A+' : 'A-'}
            </button>
            <button
              type="button"
              onClick={() => setShowContextToolbar(false)}
              className="px-1.5 py-1 text-gray-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {/* Code Content Box */}
        <div
          className={`overflow-x-auto p-3.5 leading-relaxed ${maxHeight} ${
            fontSize === 'sm' ? 'text-sm' : 'text-xs'
          }`}
        >
          {language === 'ascii' ? (
            <pre className="text-emerald-400 whitespace-pre font-mono leading-tight">
              {code}
            </pre>
          ) : (
            <div className="table w-full border-collapse">
              {tokenizedLines?.map((tokens, lineIdx) => (
                <div key={lineIdx} className="table-row hover:bg-white/[0.03] transition-colors">
                  {showLineNumbers && (
                    <span className="table-cell select-none pr-4 text-right text-[var(--rl-text-muted)] opacity-50 font-mono w-10 text-[11px]">
                      {lineIdx + 1}
                    </span>
                  )}
                  <span className="table-cell whitespace-pre font-mono">
                    {tokens.map((token, tokIdx) => {
                      let colorClass = 'text-[var(--rl-text-primary)]';
                      if (token.type === 'keyword') {
                        colorClass = 'text-pink-400 font-semibold';
                      } else if (token.type === 'hook') {
                        colorClass = 'text-cyan-300 font-semibold';
                      } else if (token.type === 'angular') {
                        colorClass = 'text-red-400 font-semibold';
                      } else if (token.type === 'type') {
                        colorClass = 'text-amber-300 font-medium';
                      } else if (token.type === 'tag') {
                        colorClass = 'text-violet-400 font-semibold';
                      } else if (token.type === 'string') {
                        colorClass = 'text-emerald-300';
                      } else if (token.type === 'number') {
                        colorClass = 'text-blue-300';
                      } else if (token.type === 'comment') {
                        colorClass = 'text-gray-500 italic';
                      }

                      return (
                        <span key={tokIdx} className={colorClass}>
                          {token.value}
                        </span>
                      );
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);
CodeViewer.displayName = 'CodeViewer';
