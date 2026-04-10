import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Language } from '../shared/types';
import { theme } from '../styles/theme';

const SUGGESTED_QUESTIONS: Record<Language, string[]> = {
  en: [
    'What are the four Network Readiness Levels and when is each activated?',
    'What steps must be completed in the pre-deployment communications checklist?',
    'How should traffic be prioritised when the network enters NRL-2 or worse?',
    'What is the failover activation procedure when a primary network path is lost?',
    'What must be included in a Resilience Incident Report?',
    'What are the roles and responsibilities of the Watch Supervisor and Communications Lead?',
    'What are the most common failure patterns observed in training events?',
    'What are the five stages of the contingency planning cycle and their time targets?',
    'What triggers the contingency coordination process?',
    'What must every option note include during Stage 3 option development?',
    'What are the traceability rules that apply to every planning serial?',
    'When is immediate escalation to the Chief of Staff required?',
    'What records must be retained for each contingency planning event?',
    'How should assumption categories be used during the assumption review stage?',
    'What does the execution handoff package contain?',
  ],
  fr: [
    'Quels sont les quatre niveaux de préparation réseau et quand chacun est-il activé\u00a0?',
    'Quelles étapes doivent être complétées dans la liste de vérification des communications pré-déploiement\u00a0?',
    'Comment le trafic doit-il être priorisé lorsque le réseau passe en NRL-2 ou pire\u00a0?',
    'Quelle est la procédure d\'activation du basculement lorsqu\'un chemin réseau principal est perdu\u00a0?',
    'Que doit contenir un rapport d\'incident de résilience\u00a0?',
    'Quels sont les rôles et responsabilités du superviseur de quart et du responsable des communications\u00a0?',
    'Quels sont les schémas de défaillance les plus courants observés lors des exercices\u00a0?',
    'Quelles sont les cinq étapes du cycle de planification d\'urgence et leurs délais cibles\u00a0?',
    'Qu\'est-ce qui déclenche le processus de coordination d\'urgence\u00a0?',
    'Que doit inclure chaque note d\'option lors de l\'étape 3 de développement des options\u00a0?',
    'Quelles sont les règles de traçabilité applicables à chaque série de planification\u00a0?',
    'Quand une escalade immédiate au chef d\'état-major est-elle requise\u00a0?',
    'Quels documents doivent être conservés pour chaque événement de planification d\'urgence\u00a0?',
    'Comment les catégories d\'hypothèses doivent-elles être utilisées lors de l\'étape de révision\u00a0?',
    'Que contient le dossier de transfert d\'exécution\u00a0?',
  ],
};

interface QueryInputProps {
  onSubmit: (query: string) => void;
  isLoading: boolean;
}

export const QueryInput: React.FC<QueryInputProps> = ({ onSubmit, isLoading }) => {
  const { language, t } = useLanguage();
  const questions = SUGGESTED_QUESTIONS[language];
  const [value, setValue] = useState('');
  const [btnHovered, setBtnHovered] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Close suggestions when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || isLoading) return;
    onSubmit(trimmed);
    setValue('');
    setShowSuggestions(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSubmit();
    if (e.key === 'Escape') setShowSuggestions(false);
  };

  const handleSuggestionClick = (q: string) => {
    onSubmit(q);
    setValue('');
    setShowSuggestions(false);
  };

  // Filter suggestions based on current input, or show all when empty
  const filtered = value.trim()
    ? questions.filter(q => q.toLowerCase().includes(value.toLowerCase()))
    : questions;

  return (
    <div
      ref={wrapperRef}
      style={{
        position: 'relative',
        display: 'flex',
        gap: '8px',
        padding: '12px 16px',
        borderTop: `1px solid ${theme.border}`,
        backgroundColor: theme.bg,
      }}
    >
      {/* Suggestions dropdown */}
      {showSuggestions && !isLoading && filtered.length > 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: '100%',
            left: '16px',
            right: '16px',
            backgroundColor: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: '10px',
            marginBottom: '6px',
            overflow: 'hidden',
            boxShadow: '0 -4px 24px rgba(0,0,0,0.4)',
            zIndex: 100,
          }}
          role="listbox"
          aria-label="Suggested questions"
        >
          <div
            style={{
              padding: '8px 12px 6px',
              fontSize: '11px',
              fontWeight: 600,
              color: theme.textSecondary,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              borderBottom: `1px solid ${theme.border}`,
            }}
          >
            {t('suggestedQuestions')}
          </div>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: '4px 0',
              maxHeight: '260px',
              overflowY: 'auto',
            }}
          >
            {filtered.map((q, i) => (
              <li
                key={i}
                role="option"
                aria-selected={false}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                onMouseDown={() => handleSuggestionClick(q)}
                style={{
                  padding: '9px 14px',
                  fontSize: '13px',
                  color: hoveredIndex === i ? theme.textPrimary : theme.textSecondary,
                  backgroundColor: hoveredIndex === i ? '#1f2937' : 'transparent',
                  cursor: 'pointer',
                  transition: 'background-color 0.12s ease, color 0.12s ease',
                  borderLeft: hoveredIndex === i ? `2px solid #00b4d8` : '2px solid transparent',
                }}
              >
                {q}
              </li>
            ))}
          </ul>
        </div>
      )}

      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setShowSuggestions(true)}
        onKeyDown={handleKeyDown}
        disabled={isLoading}
        placeholder={t('queryPlaceholder')}
        aria-label="Query input"
        aria-haspopup="listbox"
        aria-expanded={showSuggestions}
        style={{
          flex: 1,
          backgroundColor: theme.surface,
          color: theme.textPrimary,
          border: `1px solid ${showSuggestions ? '#00b4d8' : theme.border}`,
          borderRadius: '8px',
          padding: '10px 14px',
          fontSize: '14px',
          outline: 'none',
          opacity: isLoading ? 0.5 : 1,
          cursor: isLoading ? 'not-allowed' : 'text',
          transition: 'border-color 0.15s ease',
        }}
      />
      <button
        onClick={handleSubmit}
        disabled={isLoading || !value.trim()}
        onMouseEnter={() => setBtnHovered(true)}
        onMouseLeave={() => setBtnHovered(false)}
        aria-label="Submit query"
        style={{
          background: theme.accentGradient,
          color: '#ffffff',
          border: 'none',
          borderRadius: '8px',
          padding: '10px 20px',
          fontSize: '14px',
          fontWeight: 600,
          cursor: isLoading || !value.trim() ? 'not-allowed' : 'pointer',
          opacity: isLoading || !value.trim() ? 0.5 : 1,
          filter: btnHovered && !isLoading && value.trim() ? 'brightness(1.15)' : 'brightness(1)',
          transition: 'filter 0.15s ease, opacity 0.15s ease',
          whiteSpace: 'nowrap',
        }}
      >
        {t('sendButton')}
      </button>
    </div>
  );
};
