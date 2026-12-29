import React, { useCallback, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Box, Layers3, Sparkles } from 'lucide-react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import { BottomSheet, SegmentedControl } from '../ui/DesignSystem';
import { WORLD2CODE_GITHUB_URL, findWorld2CodeDemo, type World2CodeDemoId } from '../../../shared/world2code';
import { World2CodeGallery } from './World2CodeGallery';
import { World2CodePlayerSheet } from './World2CodePlayerSheet';
import { World2CodeInspector } from './World2CodeInspector';
import { World2CodeStudio } from './World2CodeStudio';
import './world2code.css';

interface World2CodeWorldViewProps {
  lang: AppLanguage;
}

type SectionTab = 'worlds' | 'studio';

export const World2CodeWorldView: React.FC<World2CodeWorldViewProps> = ({ lang }) => {
  const t = (es: string, ca: string, en: string) => pickLang(lang, { es, ca, en });
  const reduceMotion = useReducedMotion();
  const [section, setSection] = useState<SectionTab>('worlds');
  const [activeId, setActiveId] = useState<World2CodeDemoId | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [seed, setSeed] = useState<{ html: string | null; prompt?: string } | null>(null);

  const activeDemo = activeId ? findWorld2CodeDemo(activeId) : null;

  const openWorld = useCallback((id: World2CodeDemoId) => {
    setActiveId(id);
    setInspectorOpen(false);
  }, []);

  const closePlayer = useCallback(() => {
    setActiveId(null);
    setInspectorOpen(false);
  }, []);

  const goStudio = useCallback((html: string | null, prompt?: string) => {
    setSeed({ html, prompt });
    setActiveId(null);
    setInspectorOpen(false);
    setSection('studio');
  }, []);

  const consumeSeed = useCallback(() => setSeed(null), []);

  return (
    <div className="w2c-root" data-testid="world2code-root">
      <header className="w2c-hero">
        <div className="w2c-hero-top">
          <span className="w2c-hero-badge">
            <Box className="w-4 h-4" aria-hidden="true" />
            World2Code
          </span>
          <a
            className="w2c-hero-link"
            href={WORLD2CODE_GITHUB_URL}
            target="_blank"
            rel="noreferrer noopener"
          >
            {t('Repositorio', 'Repositori', 'Repository')}
          </a>
        </div>
        <h1>{t('Mundos 3D ejecutables', 'Mons 3D executables', 'Executable 3D worlds')}</h1>
        <p className="w2c-hero-copy">
          {t(
            'Seis mundos WebGL 2 jugables al instante, con replay por capítulos y Take over en vivo. Crea los tuyos con el estudio de IA.',
            'Sis mons WebGL 2 jugables a l\'instant, amb replay per capítols i Take over en directe. Crea els teus amb l\'estudi d\'IA.',
            'Six instantly playable WebGL 2 worlds with chapter replay and live Take over. Build your own with the AI studio.'
          )}
        </p>
      </header>

      <div className="w2c-section-tabs">
        <SegmentedControl<SectionTab>
          layoutId="w2c-section"
          value={section}
          onChange={(next) => {
            triggerHaptic('light');
            setSection(next);
          }}
          options={[
            {
              id: 'worlds',
              label: t('6 mundos', '6 mons', '6 worlds'),
              icon: <Layers3 className="w-4 h-4" aria-hidden="true" />,
            },
            {
              id: 'studio',
              label: t('Estudio IA', 'Estudi IA', 'AI studio'),
              icon: <Sparkles className="w-4 h-4" aria-hidden="true" />,
            },
          ]}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {section === 'worlds' ? (
          <motion.div
            key="w2c-gallery-section"
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <World2CodeGallery lang={lang} onOpenWorld={openWorld} />
          </motion.div>
        ) : (
          <motion.div
            key="w2c-studio-section"
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            <World2CodeStudio
              lang={lang}
              seedHtml={seed?.html}
              seedPrompt={seed?.prompt}
              onSeedConsumed={consumeSeed}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {activeDemo && (
        <World2CodePlayerSheet
          demo={activeDemo}
          lang={lang}
          onClose={closePlayer}
          onInspect={() => setInspectorOpen(true)}
          suspended={inspectorOpen}
        />
      )}

      {activeDemo && (
        <BottomSheet
          isOpen={inspectorOpen}
          onClose={() => setInspectorOpen(false)}
          title={t('Inspeccionar mundo', 'Inspeccionar món', 'Inspect world')}
          subtitle={pickLang(lang, {
            es: activeDemo.nameEs,
            ca: activeDemo.nameCa,
            en: activeDemo.name,
          })}
          icon={<Layers3 className="w-4 h-4" aria-hidden="true" />}
          lang={lang}
          maxWidth="sm:max-w-3xl"
        >
          <World2CodeInspector demoId={activeDemo.id} lang={lang} />
          <button
            type="button"
            className="w2c-ghost-btn w2c-inspect-studio-link"
            onClick={() => {
              setInspectorOpen(false);
              goStudio(
                null,
                t(
                  `Crea una variación de este mundo: ${activeDemo.nameEs}. ${activeDemo.controlsEs}`,
                  `Crea una variació d'aquest món: ${activeDemo.nameCa}. ${activeDemo.controlsCa}`,
                  `Create a variation of this world: ${activeDemo.name}. ${activeDemo.controlsEn}`
                )
              );
            }}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            {t('Crear una variación con IA', 'Crear una variació amb IA', 'Create an AI variation')}
          </button>
        </BottomSheet>
      )}
    </div>
  );
};
