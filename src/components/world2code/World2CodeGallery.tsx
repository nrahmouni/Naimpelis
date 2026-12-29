import React from 'react';
import { ArrowUpRight, BookOpen, Clock3, Github, Layers3, Sparkles, Swords } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  WORLD2CODE_DEMOS,
  WORLD2CODE_GITHUB_URL,
  WORLD2CODE_PAPER_URL,
  WORLD2CODE_PROJECT_URL,
  world2CodePreviewUrl,
  type World2CodeDemoId,
} from '../../../shared/world2code';

interface World2CodeGalleryProps {
  lang: AppLanguage;
  onOpenWorld: (id: World2CodeDemoId) => void;
}

export const World2CodeGallery: React.FC<World2CodeGalleryProps> = ({ lang, onOpenWorld }) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  return (
    <div className="w2c-gallery" data-testid="world2code-gallery">
      <div className="w2c-gallery-intro">
        <p className="w2c-eyebrow">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          {t('Mundos 3D jugables en la web', 'Mons 3D jugables al navegador', 'Playable 3D worlds on the web')}
        </p>
        <div className="w2c-external-links">
          <a href={WORLD2CODE_GITHUB_URL} target="_blank" rel="noreferrer noopener">
            <Github className="w-3.5 h-3.5" aria-hidden="true" /> GitHub
          </a>
          <a href={WORLD2CODE_PROJECT_URL} target="_blank" rel="noreferrer noopener">
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            {t('Proyecto', 'Projecte', 'Project')}
          </a>
          <a href={WORLD2CODE_PAPER_URL} target="_blank" rel="noreferrer noopener">
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" /> arXiv
          </a>
        </div>
      </div>

      <ul className="w2c-grid" role="list">
        {WORLD2CODE_DEMOS.map((demo, index) => (
          <li key={demo.id}>
            <button
              type="button"
              className="w2c-card"
              onPointerDown={() => triggerHaptic('light')}
              onClick={() => onOpenWorld(demo.id)}
              aria-label={t(
                `Abrir ${demo.nameEs}, ${demo.durationSec.toFixed(1)} segundos, ${demo.mode === 'duel' ? 'duelo en vivo' : 'replay y take over'}`,
                `Obrir ${demo.nameCa}, ${demo.durationSec.toFixed(1)} segons, ${demo.mode === 'duel' ? 'duel en directe' : 'replay i take over'}`,
                `Open ${demo.name}, ${demo.durationSec.toFixed(1)} seconds, ${demo.mode === 'duel' ? 'live duel' : 'replay and take over'}`
              )}
            >
              <span className="w2c-card-media">
                <img
                  src={world2CodePreviewUrl(demo.id)}
                  alt=""
                  loading={index < 2 ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                />
                <span className={`w2c-card-mode ${demo.mode === 'duel' ? 'is-duel' : ''}`}>
                  {demo.mode === 'duel' ? (
                    <>
                      <Swords className="w-3 h-3" aria-hidden="true" />
                      {t('Duelo en vivo', 'Duel en directe', 'Live duel')}
                    </>
                  ) : (
                    t('Replay + Take over', 'Replay + Take over', 'Replay + Take over')
                  )}
                </span>
                <span className="w2c-card-duration">
                  <Clock3 className="w-3 h-3" aria-hidden="true" />
                  {demo.durationSec.toFixed(1)}s
                </span>
              </span>
              <span className="w2c-card-body">
                <strong>{pickLang(lang, { es: demo.nameEs, ca: demo.nameCa, en: demo.name })}</strong>
                <span className="w2c-card-meta">
                  {demo.frames} {t('fotogramas', 'fotogrames', 'frames')}
                  {demo.chapters.length > 1 && (
                    <>
                      {' · '}
                      <Layers3 className="w-3 h-3 inline-block -mt-0.5" aria-hidden="true" />{' '}
                      {demo.chapters.length} {t('capítulos', 'capítols', 'chapters')}
                    </>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
