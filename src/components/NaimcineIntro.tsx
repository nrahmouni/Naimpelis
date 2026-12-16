import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RiffanMarkSvg } from './NaimBrandLogo';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { prefersReducedMotion } from '../design-system/motion/presets';
import { RiffanVolumeIcon } from './ui/RiffanIcons';
import { playRiffanIntroSound, triggerHaptic } from '../utils/haptics';
import { pickLang } from '../utils/i18n';
import type { AppLanguage } from '../types';

interface NaimcineIntroProps {
  onComplete: () => void;
  withSound?: boolean;
  subtitle?: string;
  lang?: AppLanguage;
}

const INTRO_DURATION_MS = 3500;
const WORD_LEFT = ['R', 'i', 'f', 'f', 'a', 'n'];
const WORD_RIGHT = ['T', 'V'];

const letterVariants = {
  hidden: {
    opacity: 0,
    y: 18,
    filter: 'blur(8px)',
    scale: 1.15,
  },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    scale: 1,
    transition: {
      type: 'spring' as const,
      stiffness: 260,
      damping: 22,
      mass: 0.75,
    },
  },
};

export const RiffanIntroLogoSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <RiffanMarkSvg className={`w-full h-full rtv-brand-reveal ${className}`} />
);

export const NaimcineIntro: React.FC<NaimcineIntroProps> = ({
  onComplete,
  withSound = false,
  subtitle,
  lang = 'es',
}) => {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const tiltRef = useRef<HTMLDivElement>(null);
  const reduceMotion=useReducedMotion();
  const staticIntro=Boolean(reduceMotion)||prefersReducedMotion()||(typeof document!=='undefined'&&document.documentElement.dataset.lite==='true');
  const completedRef=useRef(false);
  const completeOnce=()=>{if(completedRef.current)return;completedRef.current=true;onCompleteRef.current();};

  const [soundActive, setSoundActive] = useState(false);

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, idx) => ({
        id: idx,
        left: `${8 + ((idx * 19) % 84)}%`,
        top: `${10 + ((idx * 23) % 80)}%`,
        size: idx % 3 === 0 ? 3 : 2,
        delay: (idx % 6) * 0.14,
        dx: idx % 2 === 0 ? 18 : -18,
        dy: -24 - (idx % 4) * 12,
        hue: idx % 3 === 0 ? '#A78BFA' : idx % 3 === 1 ? '#38BDF8' : '#F4F5F8',
      })),
    []
  );

  useEffect(() => {
    if (withSound) {
      const ok = playRiffanIntroSound();
      setSoundActive(ok);
      triggerHaptic('success');
    }

    const timer = window.setTimeout(() => {
      completeOnce();
    }, staticIntro ? 750 : INTRO_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [withSound,staticIntro]);

  const handleManualSoundTrigger = () => {
    const ok = playRiffanIntroSound();
    setSoundActive(ok);
    triggerHaptic('medium');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!el || staticIntro || e.pointerType!=='mouse' || !window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    const r = el.getBoundingClientRect();
    if(!r.width||!r.height)return;
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${(-y * 16).toFixed(1)}deg`);
    el.style.setProperty('--ry', `${(x * 16).toFixed(1)}deg`);
  };

  const resetTilt = () => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const wordmarkContainerVariants = {
    hidden: { letterSpacing: '0.28em' },
    visible: {
      letterSpacing: '0.07em',
      transition: {
        letterSpacing: { delay: 0.7, duration: 0.85, ease: [0.22, 1, 0.36, 1] as const },
        staggerChildren: 0.045,
        delayChildren: 0.72,
      },
    },
  };

  const resolvedSubtitle =
    subtitle ||
    pickLang(lang, {
      es: 'ENTRANDO A SALA...',
      ca: 'ENTRANT A LA SALA...',
      en: 'ENTERING ROOM...',
    });

  const content = staticIntro ? (
    <div role="dialog" aria-modal="true" aria-label="RiffanTV Studio Intro" className="fixed inset-0 z-[9999] bg-[#05060A] flex flex-col items-center justify-center gap-5 p-6 text-center">
      <RiffanMarkSvg className="w-28 h-28"/>
      <div className="font-display text-3xl font-black text-white">Riffan<span className="text-violet-300">TV</span></div>
      <button type="button" onClick={completeOnce} className="min-h-11 px-5 rounded-xl bg-white/10 text-sm text-white">{pickLang(lang,{es:'Saltar intro',ca:'Saltar intro',en:'Skip intro'})}</button>
    </div>
  ) : (
    <div
      onClick={handleManualSoundTrigger}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      onPointerUp={resetTilt}
      className="fixed inset-0 w-screen h-[100dvh] z-[9999] bg-[#05060a] opacity-100 flex flex-col items-center justify-center overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="RiffanTV Studio Intro"
    >
      {/* Full-viewport atmospheric radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
        style={{
          background:
            'radial-gradient(ellipse 75% 60% at 50% 45%, rgba(124, 58, 237, 0.2) 0%, rgba(56, 189, 248, 0.07) 40%, rgba(5, 6, 10, 1) 76%)',
        }}
      />

      {/* Ambient GPU-composited floating motes */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 w-full h-full overflow-hidden">
        {particles.map((pt) => (
          <motion.span
            key={pt.id}
            initial={{ opacity: 0, x: 0, y: 0, scale: 0.6 }}
            animate={{
              opacity: [0, 0.75, 0],
              x: [0, pt.dx],
              y: [0, pt.dy],
              scale: [0.6, 1.2, 0.7],
            }}
            transition={{
              duration: 2.4,
              delay: pt.delay,
              ease: 'easeOut',
            }}
            style={{
              left: pt.left,
              top: pt.top,
              width: pt.size,
              height: pt.size,
              backgroundColor: pt.hue,
              boxShadow: `0 0 10px ${pt.hue}`,
            }}
            className="absolute rounded-full will-change-transform"
          />
        ))}
      </div>

      {/* Central Isotype + Wordmark Stage */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        {/* 3D Perspective Stage for User's Animated R Logo SVG */}
        <div style={{ perspective: '900px' }} className="touch-none">
          <div
            ref={tiltRef}
            className="w-40 h-40 sm:w-48 sm:h-48 transition-transform duration-200 ease-out will-change-transform"
            style={{
              transform: 'rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))',
            }}
          >
            <RiffanIntroLogoSvg />
          </div>
        </div>

        {/* Kinetic Letter-by-Letter "Riffan TV" Wordmark */}
        <motion.div
          variants={wordmarkContainerVariants}
          initial="hidden"
          animate="visible"
          className="mt-6 sm:mt-7 font-display font-black text-4xl sm:text-5xl md:text-6xl leading-none flex items-baseline justify-center"
        >
          <span className="inline-flex items-baseline">
            {WORD_LEFT.map((char, idx) => (
              <motion.span
                key={`l-${idx}`}
                variants={letterVariants}
                className="inline-block text-[#F4F5F8] will-change-transform"
              >
                {char}
              </motion.span>
            ))}
          </span>

          <span className="inline-flex items-baseline ml-2">
            {WORD_RIGHT.map((char, idx) => (
              <motion.span
                key={`r-${idx}`}
                variants={letterVariants}
                animate={{
                  opacity: 1,
                  y: 0,
                  filter: 'blur(0px)',
                  scale: 1,
                  textShadow: [
                    '0 0 0px rgba(145,70,255,0)',
                    '0 0 28px rgba(167,139,250,0.9), 0 0 54px rgba(56,189,248,0.65)',
                    '0 0 14px rgba(145,70,255,0.45)',
                  ],
                }}
                transition={{
                  opacity: { delay: 0.72 + (WORD_LEFT.length + idx) * 0.045, duration: 0.35 },
                  y: { type: 'spring', stiffness: 260, damping: 22, delay: 0.72 + (WORD_LEFT.length + idx) * 0.045 },
                  filter: { delay: 0.72 + (WORD_LEFT.length + idx) * 0.045, duration: 0.35 },
                  scale: { type: 'spring', stiffness: 260, damping: 22, delay: 0.72 + (WORD_LEFT.length + idx) * 0.045 },
                  textShadow: { delay: 1.4, duration: 1.0, ease: 'easeInOut' },
                }}
                className="inline-block bg-gradient-to-r from-[#C084FC] via-[#9146FF] to-[#38BDF8] bg-clip-text text-transparent will-change-transform"
              >
                {char}
              </motion.span>
            ))}
          </span>
        </motion.div>

        {/* Optical Accent Line */}
        <motion.div
          aria-hidden="true"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ delay: 1.1, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto mt-4 h-[1.5px] w-44 sm:w-64 origin-center bg-gradient-to-r from-transparent via-[#9146FF] to-transparent will-change-transform"
        />

        {/* Subtitle ("ENTRANDO A SALA...") */}
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.25, duration: 0.45, ease: 'easeOut' }}
          className="mt-3 text-[11px] sm:text-xs uppercase tracking-[0.26em] text-zinc-300 font-semibold"
        >
          {resolvedSubtitle}
        </motion.p>
      </div>

      {/* Bottom Controls with mobile safe-area inset compliance */}
      <div
        className="fixed bottom-0 inset-x-0 z-20 flex items-center justify-between gap-3 px-5 sm:px-8 pointer-events-none"
        style={{
          paddingBottom: 'max(1.1rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1.25rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.25rem, env(safe-area-inset-right))',
        }}
      >
        {!soundActive ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleManualSoundTrigger();
            }}
            className="pointer-events-auto min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-medium text-zinc-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RiffanVolumeIcon size={15} animate="hover" />
            <span>
              {pickLang(lang, {
                es: 'Sonido RTV',
                ca: 'So RTV',
                en: 'RTV Sound',
              })}
            </span>
          </button>
        ) : (
          <div />
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            completeOnce();
          }}
          className="pointer-events-auto min-h-[38px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/14 text-xs font-semibold text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {pickLang(lang, {
            es: 'Saltar intro',
            ca: 'Saltar intro',
            en: 'Skip intro',
          })}
        </button>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};

export const RiffanIntro = NaimcineIntro;
