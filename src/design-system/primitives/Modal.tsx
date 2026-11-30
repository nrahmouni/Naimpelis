import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useFocusTrap } from '../../utils/useFocusTrap';
import { useBackInterceptor } from '../../lib/backInterceptor';
import { IconButton } from './IconButton';
import { X } from '../icons/RiffanIcons';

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
