import React, { useState } from 'react';
import { ConfidenceLevel } from '../shared/types';
import { theme } from '../styles/theme';

interface ConfidenceIconProps {
  level: ConfidenceLevel | null;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onClick: () => void;
}

const pulseKeyframes = `@keyframes confidence-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}`;

const ariaLabels: Record<ConfidenceLevel, string> = {
  green: 'High confidence',
  orange: 'Medium confidence',
  red: 'Low confidence',
};

export const ConfidenceIcon: React.FC<ConfidenceIconProps> = ({
  level,
  onHoverStart,
  onHoverEnd,
  onClick,
}) => {
  const [hovered, setHovered] = useState(false);

  const handleMouseEnter = () => {
    setHovered(true);
    onHoverStart();
  };

  const handleMouseLeave = () => {
    setHovered(false);
    onHoverEnd();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  };

  const containerStyle: React.CSSProperties = {
    position: 'absolute',
    top: 6,
    right: 6,
    cursor: 'pointer',
    lineHeight: 0,
    filter: hovered ? 'brightness(1.2)' : 'none',
  };

  const svgProps = {
    width: 20,
    height: 20,
    viewBox: '0 0 20 20',
    xmlns: 'http://www.w3.org/2000/svg',
  };

  let icon: React.ReactNode;

  if (level === null) {
    icon = (
      <>
        <style>{pulseKeyframes}</style>
        <svg {...svgProps}>
          <circle
            cx="10"
            cy="10"
            r="9"
            fill={theme.textSecondary}
            style={{ animation: 'confidence-pulse 1.5s ease-in-out infinite' }}
          />
        </svg>
      </>
    );
  } else if (level === 'green') {
    icon = (
      <svg {...svgProps}>
        <circle cx="10" cy="10" r="9" fill={theme.confidenceGreen} />
        <path
          d="M6 10.5l2.5 2.5 5.5-5.5"
          stroke="#fff"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  } else if (level === 'orange') {
    icon = (
      <svg {...svgProps}>
        <path
          d="M10 1.5L19 17.5H1L10 1.5Z"
          fill={theme.confidenceOrange}
        />
        <text
          x="10"
          y="15"
          textAnchor="middle"
          fill="#fff"
          fontSize="12"
          fontWeight="bold"
          fontFamily="sans-serif"
        >
          !
        </text>
      </svg>
    );
  } else {
    // red — octagon with X
    icon = (
      <svg {...svgProps}>
        <polygon
          points="6,1 14,1 19,6 19,14 14,19 6,19 1,14 1,6"
          fill={theme.error}
        />
        <path
          d="M7 7l6 6M13 7l-6 6"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <div
      style={containerStyle}
      role="button"
      tabIndex={0}
      aria-label={level === null ? 'Verifying' : ariaLabels[level]}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={onClick}
      onKeyDown={handleKeyDown}
    >
      {icon}
    </div>
  );
};
