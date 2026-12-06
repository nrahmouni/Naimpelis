import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTypeScriptReactCode,
  applyIdeKeyStroke,
  computeCursorLineCol,
  computeLineDiffSummary,
  formatBasicIndentation,
} from '../../src/features/react-lab/utils/ideCodeAssistant';

describe('VS Code IDE Code Assistant pure logic', () => {
  it('auto-indents and expands braces cleanly on Enter', () => {
    const code = 'export const App = () => {}';
    const res = applyIdeKeyStroke(code, code.length - 1, code.length - 1, 'Enter');
    assert.equal(res.handled, true);
    assert.equal(res.nextCode, 'export const App = () => {\n  \n}');
    assert.equal(res.nextSelectionStart, 'export const App = () => {\n  '.length);
  });

  it('indents single line and multi-line selections on Tab / Shift+Tab', () => {
    const code = 'const a = 1;\nconst b = 2;';
    const indented = applyIdeKeyStroke(code, 0, code.length, 'Tab', false);
    assert.equal(indented.handled, true);
    assert.equal(indented.nextCode, '  const a = 1;\n  const b = 2;');

    const dedented = applyIdeKeyStroke(indented.nextCode, 0, indented.nextCode.length, 'Tab', true);
    assert.equal(dedented.handled, true);
    assert.equal(dedented.nextCode, code);
  });

  it('auto-outdents leading whitespace when typing closing brace', () => {
    const code = 'function test() {\n  ';
    const res = applyIdeKeyStroke(code, code.length, code.length, '}');
    assert.equal(res.handled, true);
    assert.equal(res.nextCode, 'function test() {\n}');
  });

  it('auto-pairs brackets and deletes empty pairs on Backspace', () => {
    const openRes = applyIdeKeyStroke('const fn = ', 11, 11, '(');
    assert.equal(openRes.nextCode, 'const fn = ()');
    assert.equal(openRes.nextSelectionStart, 12);

    const bsRes = applyIdeKeyStroke(openRes.nextCode, 12, 12, 'Backspace');
    assert.equal(bsRes.handled, true);
    assert.equal(bsRes.nextCode, 'const fn = ');
  });

  it('detects Rules of Hooks violations, explicit any, Angular leakage, and unclosed delimiters', () => {
    const buggy = [
      'export const Bad = ({ ok }: { ok: any }) => {',
      '  if (ok) {',
      '    const [x] = useState(0);',
      '  }',
      '  return <div>@if (ok) { <span>hi</span> }</div>;',
    ].join('\n');

    const diags = analyzeTypeScriptReactCode(buggy, 'App.tsx');
    const codes = diags.map((d) => d.code);
    assert.ok(codes.includes('TS-NO-ANY'));
    assert.ok(codes.includes('REACT-HOOKS-RULE'));
    assert.ok(codes.includes('ANGULAR-SYNTAX'));
    assert.ok(codes.includes('SYNTAX-UNCLOSED'));
  });

  it('reports zero errors on clean React 19 TypeScript code', () => {
    const clean = [
      "import React, { useState } from 'react';",
      'export const Counter: React.FC = () => {',
      '  const [count, setCount] = useState<number>(0);',
      '  return <button type="button" onClick={() => setCount(c => c + 1)}>{count}</button>;',
      '};',
    ].join('\n');

    const diags = analyzeTypeScriptReactCode(clean, 'App.tsx');
    assert.equal(diags.length, 0);
  });

  it('tracks cursor line/column, formatting, and line diff summary accurately', () => {
    const text = 'line1\nline2\nline3';
    assert.deepEqual(computeCursorLineCol(text, 8), { line: 2, col: 3 });

    const diff = computeLineDiffSummary('a\nb', 'a\nc\nd');
    assert.equal(diff.modified, true);
    assert.equal(diff.removedLines, 1);
    assert.equal(diff.addedLines, 2);

    const messy = 'function x() {\nreturn 1;\n}';
    assert.equal(formatBasicIndentation(messy), 'function x() {\n  return 1;\n}');
  });
});
