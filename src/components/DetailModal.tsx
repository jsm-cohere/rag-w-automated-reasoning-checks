import React, { useEffect, useRef, useCallback } from 'react';
import type { VerificationResult, ConfidenceLevel } from '../shared/types';
import { useLanguage } from '../i18n/LanguageContext';
import { theme } from '../styles/theme';

interface DetailModalProps {
  result: VerificationResult;
  level: ConfidenceLevel;
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLElement>;
}

const groundingKey = {
  strong: 'groundingStrong',
  moderate: 'groundingModerate',
  weak: 'groundingWeak',
} as const;

export const DetailModal: React.FC<DetailModalProps> = ({
  result,
  level: _level,
  isOpen,
  onClose,
  returnFocusRef,
}) => {
  const { t } = useLanguage();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    },
    [onClose]
  );

  // Focus the close button on mount; return focus on unmount
  useEffect(() => {
    if (!isOpen) return;

    closeButtonRef.current?.focus();
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      returnFocusRef.current?.focus();
    };
  }, [isOpen, handleKeyDown, returnFocusRef]);

  if (!isOpen) return null;

  const titleId = 'detail-modal-title';

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0,0,0,0.6)',
          zIndex: 2000,
        }}
        onClick={onClose}
        data-testid="detail-modal-backdrop"
      />

      {/* Modal */}
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          maxWidth: 500,
          maxHeight: '80vh',
          overflowY: 'auto',
          backgroundColor: theme.surface,
          border: `1px solid ${theme.border}`,
          borderRadius: 12,
          color: theme.textPrimary,
          zIndex: 2001,
          padding: 24,
          width: '90vw',
        }}
        data-testid="detail-modal"
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 id={titleId} style={{ margin: 0, fontSize: 18, color: theme.textPrimary }}>
            {t('detailModalTitle')}
          </h2>
          <button
            ref={closeButtonRef}
            onClick={onClose}
            aria-label={t('detailModalClose')}
            style={{
              background: 'none',
              border: 'none',
              color: theme.textSecondary,
              fontSize: 20,
              cursor: 'pointer',
              padding: 4,
              lineHeight: 1,
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.filter = 'brightness(1.4)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.filter = 'none';
            }}
          >
            ✕
          </button>
        </div>

        {/* Errors section */}
        {result.errors.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 15, color: theme.error }}>
              {t('verificationErrors')} ({result.errors.length})
            </h3>
            {result.errors.map((err, i) => (
              <div
                key={`error-${i}`}
                style={{
                  borderLeft: `3px solid ${theme.error}`,
                  paddingLeft: 12,
                  marginBottom: 8,
                }}
              >
                <p style={{ margin: '0 0 4px', fontStyle: 'italic', color: theme.textSecondary }}>
                  &ldquo;{err.quote}&rdquo;
                </p>
                <p style={{ margin: 0, color: theme.textPrimary }}>{err.explanation}</p>
              </div>
            ))}
          </div>
        )}

        {/* Inaccuracies section */}
        {result.inaccuracies.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 15, color: theme.confidenceOrange }}>
              {t('verificationInaccuracies')} ({result.inaccuracies.length})
            </h3>
            {result.inaccuracies.map((item, i) => (
              <div
                key={`inaccuracy-${i}`}
                style={{
                  borderLeft: `3px solid ${theme.confidenceOrange}`,
                  paddingLeft: 12,
                  marginBottom: 8,
                }}
              >
                <p style={{ margin: '0 0 4px', fontStyle: 'italic', color: theme.textSecondary }}>
                  &ldquo;{item.quote}&rdquo;
                </p>
                <p style={{ margin: 0, color: theme.textPrimary }}>{item.explanation}</p>
              </div>
            ))}
          </div>
        )}

        {/* Source Grounding section */}
        <div>
          <h3 style={{ margin: '0 0 8px', fontSize: 15, color: theme.textPrimary }}>
            {t('sourceGrounding')}
          </h3>
          <p style={{ margin: '0 0 12px', color: theme.textPrimary }}>
            {result.groundingScore.toFixed(2)} &mdash; {t(groundingKey[result.groundingQuality])}
          </p>

          <h4 style={{ margin: '0 0 8px', fontSize: 14, color: theme.textSecondary }}>
            {t('chunkScoresHeading')}
          </h4>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {result.chunkScores.map((chunk, i) => (
              <li
                key={`chunk-${i}`}
                style={{
                  padding: '4px 0',
                  color: theme.textPrimary,
                  fontSize: 13,
                  borderBottom: `1px solid ${theme.border}`,
                }}
              >
                {chunk.filename} — chunk {chunk.chunkIndex} — {chunk.relevanceScore.toFixed(3)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
};
