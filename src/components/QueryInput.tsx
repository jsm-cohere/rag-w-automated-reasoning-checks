import React, { useState } from 'react';
import { theme } from '../styles/theme';

interface QueryInputProps {
  onSubmit: (query: string) => void;
  isLoading: boolean;
}

export const QueryInput: React.FC<QueryInputProps> = ({ onSubmit, isLoading }) => {
  const [value, setValue] = useState('');
  const [btnHovered, setBtnHovered] = useState(false);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || isLoading) return;
    onSubmit(trimmed);
    setValue('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSubmit();
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: '8px',
        padding: '12px 16px',
        borderTop: `1px solid ${theme.border}`,
        backgroundColor: theme.bg,
      }}
    >
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={isLoading}
        placeholder="Ask a question about your documents..."
        aria-label="Query input"
        style={{
          flex: 1,
          backgroundColor: theme.surface,
          color: theme.textPrimary,
          border: `1px solid ${theme.border}`,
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
        Send
      </button>
    </div>
  );
};
