import React from 'react';
import { ChatMessage } from '../shared/types';
import { SourceList } from './SourceList';
import { theme } from '../styles/theme';

interface MessageBubbleProps {
  message: ChatMessage;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  const isUser = message.role === 'user';

  const bubbleStyle: React.CSSProperties = isUser
    ? {
        alignSelf: 'flex-end',
        background: theme.accentGradient,
        color: '#ffffff',
        borderRadius: '16px 16px 4px 16px',
        padding: '10px 14px',
        maxWidth: '70%',
        fontSize: '14px',
        lineHeight: '1.5',
      }
    : {
        alignSelf: 'flex-start',
        backgroundColor: theme.surface,
        color: theme.textPrimary,
        border: `1px solid ${theme.border}`,
        borderRadius: '16px 16px 16px 4px',
        padding: '10px 14px',
        maxWidth: '75%',
        fontSize: '14px',
        lineHeight: '1.5',
      };

  return (
    <div style={bubbleStyle}>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{message.content}</p>
      {!isUser && message.sources && message.sources.length > 0 && (
        <SourceList sources={message.sources} />
      )}
    </div>
  );
};
