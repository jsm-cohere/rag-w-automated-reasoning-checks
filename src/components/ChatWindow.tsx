import React, { useRef, useEffect } from 'react';
import { ChatMessage } from '../shared/types';
import { MessageBubble } from './MessageBubble';
import { LoadingIndicator } from './LoadingIndicator';
import { useLanguage } from '../i18n/LanguageContext';
import { theme } from '../styles/theme';

interface ChatWindowProps {
  messages: ChatMessage[];
  isLoading?: boolean;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({ messages, isLoading }) => {
  const { t } = useLanguage();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '16px',
        backgroundColor: theme.bg,
      }}
      role="log"
      aria-live="polite"
      aria-label="Conversation history"
    >
      {messages.length === 0 && (
        <p
          style={{
            color: theme.textSecondary,
            textAlign: 'center',
            marginTop: '40px',
            fontSize: '14px',
          }}
        >
          {t('askToGetStarted')}
        </p>
      )}
      {messages.map((msg) => (
        <MessageBubble key={msg.id} message={msg} />
      ))}
      {isLoading && (
        <div style={{ alignSelf: 'flex-start' }}>
          <LoadingIndicator />
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
};
