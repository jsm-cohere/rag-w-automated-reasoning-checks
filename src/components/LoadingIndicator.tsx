import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { theme } from '../styles/theme';

export const LoadingIndicator: React.FC = () => {
  const { t } = useLanguage();
  return (
    <>
      <style>{`
        @keyframes spin {
          0%   { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
          padding: '16px',
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            border: `3px solid ${theme.border}`,
            borderTopColor: '#00b4d8',
            borderRightColor: '#0077b6',
            animation: 'spin 0.8s linear infinite',
          }}
          aria-hidden="true"
        />
        <span
          style={{
            color: theme.textSecondary,
            fontSize: '13px',
          }}
          role="status"
          aria-live="polite"
        >
          {t('searchingDocuments')}
        </span>
      </div>
    </>
  );
};
