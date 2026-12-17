import { describe,it,expect } from 'vitest';
import { estimateLanguageProgress } from '../src/components/catalog/LanguageLoadingProgress';
describe('language lookup progress',()=>{
  it('starts low, advances and never reports completion by time alone',()=>{
    expect(estimateLanguageProgress(0)).toBe(8);
    expect(estimateLanguageProgress(3500)).toBeGreaterThan(8);
    expect(estimateLanguageProgress(120000)).toBe(94);
  });
});