import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { pickLang } from '../../utils/i18n';
import type { AppLanguage } from '../../types';

interface Props {
  title: string;
  lang: AppLanguage;
  onClose: () => void;
  stage: HTMLElement | null;
  inStage: boolean;
  children: React.ReactNode;
}

/** All player option lists share one bounded, scrollable dialog.
 * Inline players portal outside the clipped video; full-screen/rotated players
 * stay inside their own coordinate space and native fullscreen subtree.
 */
export function PlayerOptionsDialog({title,lang,onClose,stage,inStage,children}:Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(true,onClose,ref,{autoFocusSelector:'[data-player-options-close]'});
  useBackInterceptor(true,titleId,onClose,{priority:85,lockScroll:!inStage});
  if(typeof document==='undefined') return null;
  const host = inStage && stage ? stage : document.body;
  return createPortal(
    <div className={'rtv-player-options-layer '+(host===document.body?'rtv-player-options-viewport':'rtv-player-options-stage')}
      onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)onClose();}}
      onPointerDown={e=>e.stopPropagation()}
      onPointerUp={e=>e.stopPropagation()}
      onTouchStart={e=>e.stopPropagation()}
      onTouchEnd={e=>e.stopPropagation()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} data-tv-modal="true" className="rtv-player-options-dialog">
        <header className="rtv-player-options-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" data-player-options-close="true" data-tv-close="true" aria-label={pickLang(lang,{es:'Cerrar',ca:'Tancar',en:'Close'})} onClick={onClose}><X size={21} aria-hidden="true"/></button>
        </header>
        <div role="menu" aria-labelledby={titleId} className="rtv-player-options-content">{children}</div>
      </div>
    </div>,host
  );
}
