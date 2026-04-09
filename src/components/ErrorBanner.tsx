import React from 'react';
import { theme } from '../styles/theme';

interface ErrorBannerProps {
  message: string;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({ message }) => {
  const [hovered, setHovered] = React.useState(false);

  const style: React.CSSProperties = {
    backgroundColor: hovered ? '#ff6b63' : theme.error,
    color: '#ffffff',
    padding: '12px 16px',
    borderRadius: '8px',
    fontWeight: 600,
    fontSize: '14px',
    border: `1px solid #ff4444`,
    transition: 'filter 0.15s ease',
    filter: hovered ? 'brightness(1.15)' : 'brightness(1)',
    userSelect: 'none',
  };

  return (
    <div
      style={style}
      role="alert"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      ⚠ {message}
    </div>
  );
};
