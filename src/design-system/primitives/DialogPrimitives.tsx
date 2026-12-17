import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { useSuppressFloatingBubble } from '../../utils/useSuppressFloatingBubble';
import { IconButton } from './ActionPrimitives';
import { RiffanCloseIcon, X } from '../icons/RiffanIcons';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  lang?: AppLanguage;
  glass?: boolean;
}

export const Sheet: React.FC<SheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  maxWidth = 'sm:max-w-lg',
  lang = 'es',
  glass = false,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  useFocusTrap(isOpen, onClose, sheetRef);
  useSuppressFloatingBubble(isOpen);
  useBackInterceptor(isOpen, `ds-sheet-${titleId}`, onClose, {
    priority: 25,
    lockScroll: true,
  });

  const content = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className="fixed inset-0 z-[235] bg-black/80 flex items-end sm:items-center justify-center sm:p-4 overflow-x-clip"
          onClick={onClose}
        >
          <motion.div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 480) {
                onClose();
              }
            }}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`w-full min-w-0 max-w-full ${maxWidth} rounded-t-[var(--radius-xl)] sm:rounded-[var(--radius-xl)] ${
              glass ? 'glass-panel' : 'bg-[var(--bg-surface)] border-t sm:border border-[var(--border-strong)]'
            } shadow-[var(--shadow-elevation-3)] overflow-hidden flex flex-col max-h-[88dvh] outline-none`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 pb-1 flex justify-center sm:hidden touch-none shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                {icon && (
                  <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--brand-primary)]/15 border border-[var(--brand-primary)]/35 flex items-center justify-center text-[var(--brand-glow)] shrink-0">
                    {icon}
                  </div>
                )}
                <div className="min-w-0">
                  <h3
                    id={titleId}
                    className="font-display text-base font-bold text-[var(--text-primary)] tracking-tight leading-snug"
                  >
                    {title}
                  </h3>
                  {subtitle && (
                    <p className="text-xs text-[var(--text-secondary)] leading-snug mt-0.5">{subtitle}</p>
                  )}
                </div>
              </div>
              <IconButton
                onClick={onClose}
                variant="ghost"
                aria-label={pickLang(lang, { es: 'Cerrar', ca: 'Tancar', en: 'Close' })}
              >
                <RiffanCloseIcon size={20} animate="hover" />
              </IconButton>
            </div>

            <div
              className={`p-4 sm:p-5 overflow-y-auto overflow-x-clip min-w-0 w-full custom-scrollbar space-y-4 ${
                footer ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'
              }`}
            >
              {children}
            </div>

            {footer && (
              <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-[var(--border-subtle)] pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};

export type BottomSheetProps = SheetProps;
export const BottomSheet = Sheet;

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  glass?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
  glass = false,
}) => {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  useFocusTrap(isOpen, onClose, modalRef);
  useBackInterceptor(isOpen, `ds-modal-${titleId}`, onClose, { priority: 28, lockScroll: true });

  const body = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[240] bg-black/80 flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} rounded-[var(--radius-xl)] ${
              glass ? 'glass-panel' : 'bg-[var(--bg-surface)] border border-[var(--border-strong)]'
            } shadow-[var(--shadow-elevation-3)] overflow-hidden outline-none flex flex-col max-h-[88dvh]`}
          >
            {(title || subtitle) && (
              <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {title && (
                    <h2 id={titleId} className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {title}
                    </h2>
                  )}
                  {subtitle && <p className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</p>}
                </div>
                <IconButton variant="ghost" onClick={onClose} aria-label="Cerrar">
                  <X className="w-5 h-5" />
                </IconButton>
              </div>
            )}
            <div className="p-5 overflow-y-auto custom-scrollbar">{children}</div>
            {footer && (
              <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(body, document.body);
  }
  return body;
};
