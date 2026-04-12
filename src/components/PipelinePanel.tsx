import React, { useState } from 'react';
import { QueryTrace, StepStatus } from '../shared/types';
import { useLanguage } from '../i18n/LanguageContext';
import { theme } from '../styles/theme';

import type { Translations } from '../i18n/translations';

interface PipelinePanelProps {
  traces: QueryTrace[];
  isOpen: boolean;
  onToggle: () => void;
}

const STEP_META: Record<string, { icon: string; labelKey: keyof Translations; descKey: keyof Translations }> = {
  embed: {
    icon: '🔍',
    labelKey: 'semanticSearch',
    descKey: 'semanticSearchDesc',
  },
  rerank: {
    icon: '⚖️',
    labelKey: 'reranking',
    descKey: 'rerankingDesc',
  },
  generate: {
    icon: '✍️',
    labelKey: 'generatingAnswer',
    descKey: 'generatingAnswerDesc',
  },
  verify: {
    icon: '🔎',
    labelKey: 'verifyStepLabel',
    descKey: 'verifyStepDesc',
  },
};

function StatusIcon({ status }: { status: StepStatus }) {
  if (status === 'loading') {
    return (
      <>
        <style>{`@keyframes spin-sm{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}`}</style>
        <span
          style={{
            display: 'inline-block',
            width: '14px',
            height: '14px',
            borderRadius: '50%',
            border: '2px solid #30363d',
            borderTopColor: '#00b4d8',
            animation: 'spin-sm 0.7s linear infinite',
            flexShrink: 0,
          }}
          aria-label="In progress"
        />
      </>
    );
  }
  if (status === 'done') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '16px',
          height: '16px',
          borderRadius: '50%',
          backgroundColor: '#238636',
          color: '#fff',
          fontSize: '9px',
          fontWeight: 700,
          flexShrink: 0,
        }}
        aria-label="Complete"
      >
        ✓
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '16px',
          height: '16px',
          borderRadius: '50%',
          backgroundColor: theme.error,
          color: '#fff',
          fontSize: '9px',
          fontWeight: 700,
          flexShrink: 0,
        }}
        aria-label="Error"
      >
        ✕
      </span>
    );
  }
  // pending
  return (
    <span
      style={{
        display: 'inline-block',
        width: '14px',
        height: '14px',
        borderRadius: '50%',
        border: `2px solid ${theme.border}`,
        flexShrink: 0,
      }}
      aria-label="Pending"
    />
  );
}

function TraceCard({ trace }: { trace: QueryTrace }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(true);
  const allDone = trace.steps.every(s => s.status === 'done' || s.status === 'error');

  return (
    <div
      style={{
        border: `1px solid ${theme.border}`,
        borderRadius: '10px',
        overflow: 'hidden',
        marginBottom: '10px',
      }}
    >
      {/* Query header */}
      <button
        onClick={() => setExpanded(e => !e)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '9px 12px',
          backgroundColor: '#161b22',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
        aria-expanded={expanded}
      >
        <span
          style={{
            fontSize: '12px',
            fontWeight: 600,
            color: theme.textPrimary,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {trace.querySnippet}
        </span>
        <span
          style={{
            fontSize: '10px',
            color: theme.textSecondary,
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
            flexShrink: 0,
          }}
        >
          ▼
        </span>
      </button>

      {/* Steps */}
      {expanded && (
        <div style={{ padding: '8px 12px 10px', backgroundColor: theme.bg }}>
          {trace.steps.map((step, i) => {
            const meta = STEP_META[step.id] ?? { icon: '⚙️', labelKey: undefined, descKey: undefined };
            const label = meta.labelKey ? t(meta.labelKey) : step.label;
            const description = meta.descKey ? t(meta.descKey) : '';
            const isLast = i === trace.steps.length - 1;
            return (
              <div
                key={step.id}
                style={{
                  display: 'flex',
                  gap: '10px',
                  position: 'relative',
                  paddingBottom: isLast ? 0 : '14px',
                }}
              >
                {/* Vertical connector line */}
                {!isLast && (
                  <div
                    style={{
                      position: 'absolute',
                      left: '7px',
                      top: '18px',
                      bottom: 0,
                      width: '2px',
                      backgroundColor: theme.border,
                    }}
                  />
                )}

                {/* Status icon */}
                <div style={{ paddingTop: '2px', zIndex: 1 }}>
                  <StatusIcon status={step.status} />
                </div>

                {/* Step content */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ fontSize: '13px' }}>{meta.icon}</span>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: step.status === 'loading' ? '#00b4d8' : theme.textPrimary,
                        transition: 'color 0.2s ease',
                      }}
                    >
                      {label}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: '2px 0 0',
                      fontSize: '11px',
                      color: theme.textSecondary,
                      lineHeight: '1.4',
                    }}
                  >
                    {step.status === 'done' && step.detail ? step.detail : description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const PipelinePanel: React.FC<PipelinePanelProps> = ({ traces, isOpen, onToggle }) => {
  const { t } = useLanguage();
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: isOpen ? '280px' : '40px',
        minWidth: isOpen ? '280px' : '40px',
        borderLeft: `1px solid ${theme.border}`,
        backgroundColor: '#0d1117',
        transition: 'width 0.25s ease, min-width 0.25s ease',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {/* Toggle button */}
      <button
        onClick={onToggle}
        title={isOpen ? 'Collapse pipeline panel' : 'Expand pipeline panel'}
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '14px 12px',
          backgroundColor: 'transparent',
          border: 'none',
          borderBottom: `1px solid ${theme.border}`,
          cursor: 'pointer',
          color: theme.textSecondary,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
        }}
      >
        <span style={{ fontSize: '16px', flexShrink: 0 }}>⚡</span>
        {isOpen && (
          <span
            style={{
              fontSize: '12px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: theme.textSecondary,
            }}
          >
            {t('pipelineActivity')}
          </span>
        )}
        {isOpen && (
          <span style={{ marginLeft: 'auto', fontSize: '11px' }}>✕</span>
        )}
      </button>

      {/* Traces list */}
      {isOpen && (
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '12px',
          }}
        >
          {traces.length === 0 && (
            <p
              style={{
                fontSize: '12px',
                color: theme.textSecondary,
                textAlign: 'center',
                marginTop: '24px',
                lineHeight: '1.6',
              }}
            >
              {t('pipelineEmpty')}
            </p>
          )}
          {[...traces].reverse().map(trace => (
            <TraceCard key={trace.id} trace={trace} />
          ))}
        </div>
      )}
    </div>
  );
};
