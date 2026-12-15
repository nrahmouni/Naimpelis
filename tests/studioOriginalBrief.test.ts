import {describe,it,expect} from 'vitest';
import {studioBriefTimeline,buildStudioBriefTemplate,STUDIO_BRIEF_DURATIONS} from '../shared/studioOriginalBrief';

describe('Original short-form brief',()=>{
  it('covers the requested duration with contiguous positive-length narrative blocks',()=>{
    for(const duration of STUDIO_BRIEF_DURATIONS){
      const beats=studioBriefTimeline(duration);
      expect(beats[0].start).toBe(0);
      expect(beats[beats.length-1].end).toBe(duration);
      expect(beats.reduce((total,b)=>total+b.end-b.start,0)).toBe(duration);
      beats.forEach((b,i)=>{expect(b.end).toBeGreaterThan(b.start);if(i)expect(b.start).toBe(beats[i-1].end);});
    }
  });
  it('labels local outlines as placeholders rather than invented facts',()=>{
    const draft=buildStudioBriefTemplate('Cómo se ilumina una escena','curiosity',60,'es');
    expect(draft).toContain('Cómo se ilumina una escena');
    expect(draft).toContain('Palabras orientativas: 129');
    expect(draft).toContain('Fuentes y datos por verificar');
    expect(draft).toContain('Recursos propios o licenciados');
    expect(draft).toContain('[Aporta información propia o verificada]');
  });
  it('supports selected script language',()=>{
    expect(buildStudioBriefTemplate('Film lighting','review',30,'en')).toContain('Owned or licensed assets');
    expect(buildStudioBriefTemplate('Cinema','story',90,'ca')).toContain('Història original');
  });
});
