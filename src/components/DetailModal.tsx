import React, { useEffect, useRef, useCallback, useState } from 'react';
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
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);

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

        {/* Automated Reasoning section */}
        {result.verdict && (
          <div style={{ marginBottom: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15, color: theme.textPrimary }}>
              {t('automatedReasoning')}
            </h3>

            {/* Verdict badge + confidence (only show confidence for LOW_CONFIDENCE) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '4px 12px',
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#fff',
                  backgroundColor:
                    result.verdict === 'VALID' ? theme.confidenceGreen
                      : result.verdict === 'INVALID' ? theme.error
                      : theme.confidenceOrange,
                }}
              >
                {result.verdict === 'VALID' ? t('verdictValid')
                  : result.verdict === 'INVALID' ? t('verdictInvalid')
                  : t('verdictLowConfidence')}
              </span>

              {result.verdict === 'LOW_CONFIDENCE' && result.confidenceScore !== undefined && (
                <span style={{ fontSize: 13, color: theme.textSecondary }}>
                  {t('confidenceScoreLabel')}: {Math.round(result.confidenceScore * 100)}%
                </span>
              )}
            </div>

            {/* Explanation of what this means */}
            {result.verdict === 'LOW_CONFIDENCE' && (
              <p style={{ margin: '0 0 14px', fontSize: 12, color: theme.textSecondary, lineHeight: 1.5 }}>
                {t('lowConfidenceExplanation')}
              </p>
            )}
            {result.verdict === 'VALID' && (
              <p style={{ margin: '0 0 14px', fontSize: 12, color: theme.textSecondary, lineHeight: 1.5 }}>
                {t('validExplanation')}
              </p>
            )}
            {result.verdict === 'INVALID' && (
              <p style={{ margin: '0 0 14px', fontSize: 12, color: theme.textSecondary, lineHeight: 1.5 }}>
                {t('invalidExplanation')}
              </p>
            )}

            {/* Policy Rules Checklist — only show rules that were actually evaluated */}
            {result.policyUsed && result.policyUsed.rules.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <h4 style={{ margin: '0 0 8px', fontSize: 13, color: theme.textSecondary }}>
                  {t('policyRulesChecked')}
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {result.policyUsed.rules
                    .filter((rule) => {
                      const isSupporting = result.supportingRules?.includes(rule.id);
                      const isContradicting = result.contradictingRules?.includes(rule.id);
                      return isSupporting || isContradicting;
                    })
                    .map((rule) => {
                    const isSupporting = result.supportingRules?.includes(rule.id);
                    const isContradicting = result.contradictingRules?.includes(rule.id);
                    const icon = isSupporting ? '✓' : '✗';
                    const color = isSupporting ? theme.confidenceGreen : theme.error;
                    const borderColor = isSupporting ? theme.confidenceGreen : theme.error;

                    return (
                      <div
                        key={rule.id}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: `1px solid ${borderColor}`,
                          backgroundColor: isContradicting ? 'rgba(248, 81, 73, 0.06)' : 'rgba(63, 185, 80, 0.06)',
                        }}
                      >
                        <span style={{ fontSize: 14, fontWeight: 700, color, flexShrink: 0, width: 16, textAlign: 'center' }}>
                          {icon}
                        </span>
                        <div style={{ flex: 1 }}>
                          <span style={{ fontSize: 12, color: theme.textPrimary }}>
                            {rule.description}
                          </span>
                          <span style={{ fontSize: 11, color: theme.textSecondary, marginLeft: 6 }}>
                            ({rule.id})
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Counterexample */}
            {result.counterexample && (
              <div
                style={{
                  marginBottom: 14,
                  padding: '8px 12px',
                  borderRadius: 6,
                  backgroundColor: 'rgba(248, 81, 73, 0.1)',
                  border: `1px solid ${theme.error}`,
                }}
              >
                <h4 style={{ margin: '0 0 4px', fontSize: 13, color: theme.error }}>
                  {t('counterexample')}
                </h4>
                <p style={{ margin: 0, fontSize: 12, color: theme.textPrimary, whiteSpace: 'pre-wrap' }}>
                  {result.counterexample}
                </p>
              </div>
            )}

            {/* Extracted Facts (collapsible) */}
            {result.rawAssignments && result.rawAssignments.claims.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <button
                  onClick={() => setAssignmentsOpen(prev => !prev)}
                  style={{
                    background: 'none',
                    border: `1px solid ${theme.border}`,
                    borderRadius: 6,
                    color: theme.textSecondary,
                    fontSize: 12,
                    cursor: 'pointer',
                    padding: '4px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ transform: assignmentsOpen ? 'rotate(90deg)' : 'rotate(0deg)', display: 'inline-block', transition: 'transform 0.15s', fontSize: 10 }}>▶</span>
                  {t('extractedFacts')}
                </button>
                {assignmentsOpen && (
                  <div style={{ marginTop: 8, paddingLeft: 4 }}>
                    <h5 style={{ margin: '0 0 6px', fontSize: 12, color: theme.textSecondary }}>{t('claimsFromAnswer')}</h5>
                    {result.rawAssignments.claims.map((a, i) => {
                      const varDesc = result.policyUsed?.variables.find(v => v.name === a.variableName)?.description;
                      return (
                        <div key={`claim-${i}`} style={{ fontSize: 12, color: theme.textPrimary, padding: '3px 0', display: 'flex', gap: 6 }}>
                          <span style={{ color: theme.textSecondary }}>•</span>
                          <span>{varDesc || a.variableName}: <strong>{String(a.value)}</strong></span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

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
