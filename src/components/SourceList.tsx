import React, { useState } from 'react';
import { SourceReference } from '../shared/types';
import { theme } from '../styles/theme';

interface SourceListProps {
  sources: SourceReference[];
}

export const SourceList: React.FC<SourceListProps> = ({ sources }) => {
  if (!sources || sources.length === 0) return null;

  return (
    <div style={{ marginTop: '10px' }}>
      <span
        style={{
          fontSize: '11px',
          fontWeight: 600,
          color: theme.textSecondary,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}
      >
        Sources
      </span>
      <ul
        style={{
          listStyle: 'none',
          margin: '6px 0 0 0',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        {sources.map((src, i) => (
          <SourceItem key={i} source={src} index={i} />
        ))}
      </ul>
    </div>
  );
};

const SourceItem: React.FC<{ source: SourceReference; index: number }> = ({ source, index }) => {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <li
      style={{
        border: `1px solid ${open ? '#00b4d8' : hovered ? '#4a5568' : theme.border}`,
        borderRadius: '8px',
        overflow: 'hidden',
        transition: 'border-color 0.15s ease',
      }}
    >
      {/* Header row — always visible, click to toggle */}
      <button
        onClick={() => setOpen(o => !o)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        aria-expanded={open}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '7px 10px',
          backgroundColor: open ? '#0f2a3a' : hovered ? '#1a2332' : theme.surface,
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          transition: 'background-color 0.15s ease',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
          <span style={{ fontSize: '13px' }}>📄</span>
          <span
            style={{
              fontSize: '12px',
              color: open ? '#00b4d8' : theme.textSecondary,
              fontWeight: 500,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              transition: 'color 0.15s ease',
            }}
          >
            {source.filename}
          </span>
          <span
            style={{
              fontSize: '11px',
              color: theme.textSecondary,
              opacity: 0.7,
              whiteSpace: 'nowrap',
            }}
          >
            — chunk {source.chunkIndex}
          </span>
        </span>
        {/* Chevron */}
        <span
          style={{
            fontSize: '10px',
            color: theme.textSecondary,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
            flexShrink: 0,
          }}
          aria-hidden="true"
        >
          ▼
        </span>
      </button>

      {/* Accordion body */}
      {open && source.text && (
        <div
          style={{
            padding: '10px 12px',
            borderTop: `1px solid ${theme.border}`,
            backgroundColor: '#0a1929',
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: '12px',
              lineHeight: '1.7',
              color: '#c9d1d9',
              whiteSpace: 'pre-wrap',
              fontFamily: 'inherit',
            }}
          >
            {source.text}
          </p>
        </div>
      )}

      {open && !source.text && (
        <div
          style={{
            padding: '10px 12px',
            borderTop: `1px solid ${theme.border}`,
            backgroundColor: '#0a1929',
          }}
        >
          <p style={{ margin: 0, fontSize: '12px', color: theme.textSecondary, fontStyle: 'italic' }}>
            Source text not available.
          </p>
        </div>
      )}
    </li>
  );
};
