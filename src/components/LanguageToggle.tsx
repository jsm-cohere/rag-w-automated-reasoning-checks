import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Language } from '../shared/types';
import { theme } from '../styles/theme';

const LANGUAGES: { code: Language; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'fr', label: 'FR' },
];

export const LanguageToggle: React.FC = () => {
  const { language, setLanguage } = useLanguage();

  return (
    <div style={{
      display: 'flex',
      gap: '4px',
      background: theme.surface,
      border: `1px solid ${theme.border}`,
      borderRadius: '20px',
      padding: '3px',
    }}>
      {LANGUAGES.map(({ code, label }) => {
        const isActive = language === code;
        return (
          <button
            key={code}
            onClick={() => setLanguage(code)}
            style={{
              padding: '4px 12px',
              borderRadius: '16px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.05em',
              transition: 'background 0.15s, color 0.15s',
              background: isActive ? 'linear-gradient(135deg, #00b4d8, #0077b6)' : 'transparent',
              color: isActive ? '#fff' : theme.textSecondary,
            }}
            aria-pressed={isActive}
            aria-label={`Switch to ${code === 'en' ? 'English' : 'French'}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
};
