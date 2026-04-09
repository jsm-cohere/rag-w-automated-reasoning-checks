import React from 'react';
import { SourceReference } from '../shared/types';
import { theme } from '../styles/theme';

interface SourceListProps {
  sources: SourceReference[];
}

export const SourceList: React.FC<SourceListProps> = ({ sources }) => {
  if (!sources || sources.length === 0) return null;

  return (
    <div style={{ marginTop: '8px' }}>
      <span
        style={{
          fontSize: '11px',
          fontWeight: 600,
          color: theme.textSecondary,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}
      >
        Sources:
      </span>
      <ul
        style={{
          listStyle: 'none',
          margin: '4px 0 0 0',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        {sources.map((src, i) => (
          <SourceItem key={i} source={src} />
        ))}
      </ul>
    </div>
  );
};

const SourceItem: React.FC<{ source: SourceReference }> = ({ source }) => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <li
      style={{
        backgroundColor: hovered ? '#1f2937' : theme.surface,
        border: `1px solid ${theme.border}`,
        borderRadius: '6px',
        padding: '5px 10px',
        fontSize: '12px',
        color: theme.textSecondary,
        transition: 'background-color 0.15s ease',
        cursor: 'default',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      📄 {source.filename} — chunk {source.chunkIndex}
    </li>
  );
};
