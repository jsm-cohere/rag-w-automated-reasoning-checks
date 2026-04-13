import React from 'react';
import type { VerificationResult, ConfidenceLevel } from '../shared/types';
import { useLanguage } from '../i18n/LanguageContext';
import { theme } from '../styles/theme';

interface HoverTooltipProps {
  result: VerificationResult;
  level: ConfidenceLevel;
  anchorRef: React.RefObject<HTMLElement>;
  visible: boolean;
}

function buildSummaryLines(
  result: VerificationResult,
  level: ConfidenceLevel,
  t: (key: string) => string,
): string[] {
  const lines: string[] = [];

  // Automated reasoning path
  if (result.verdict) {
    const verdictLabel =
      result.verdict === 'VALID' ? t('verdictValid')
        : result.verdict === 'INVALID' ? t('verdictInvalid')
        : t('verdictLowConfidence');
    lines.push(`${t('verdict')}: ${verdictLabel}`);

    if (result.verdict === 'LOW_CONFIDENCE' && result.confidenceScore !== undefined) {
      lines.push(`${t('confidenceScoreLabel')}: ${Math.round(result.confidenceScore * 100)}%`);
    }

    const supporting = result.supportingRules?.length ?? 0;
    const contradicting = result.contradictingRules?.length ?? 0;
    if (supporting > 0) {
      lines.push(`${supporting} ${t('supportingRules')}`);
    }
    if (contradicting > 0) {
      lines.push(`${contradicting} ${t('contradictingRules')}`);
    }

    return lines;
  }

  // Old LLM-as-judge path
  if (level === 'green') {
    lines.push(t('noIssuesFound'));
  } else if (level === 'orange') {
    lines.push(`${result.inaccuracies.length} ${t('verificationInaccuracies')}`);
  } else {
    lines.push(`${result.errors.length} ${t('verificationErrors')}, ${result.inaccuracies.length} ${t('verificationInaccuracies')}`);
  }

  const qualityKey =
    result.groundingQuality === 'strong'
      ? 'groundingStrong'
      : result.groundingQuality === 'moderate'
        ? 'groundingModerate'
        : 'groundingWeak';

  lines.push(`${t('sourceGrounding')}: ${t(qualityKey)}`);

  return lines;
}

export const HoverTooltip: React.FC<HoverTooltipProps> = ({
  result,
  level,
  anchorRef: _anchorRef,
  visible,
}) => {
  const { t } = useLanguage();

  if (!visible) return null;

  const lines = buildSummaryLines(result, level, t as (key: string) => string);
  const ariaLabel = lines.join('. ');

  const style: React.CSSProperties = {
    position: 'absolute',
    top: -8,
    right: 0,
    transform: 'translateY(-100%)',
    background: theme.surface,
    border: `1px solid ${theme.border}`,
    color: theme.textPrimary,
    borderRadius: 8,
    padding: '8px 12px',
    fontSize: 12,
    boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
    zIndex: 1000,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  };

  return (
    <div role="tooltip" aria-label={ariaLabel} style={style}>
      {lines.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
    </div>
  );
};
