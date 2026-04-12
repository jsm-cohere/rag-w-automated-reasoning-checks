import React, { useState, useRef } from 'react';
import { ChatMessage } from '../shared/types';
import { SourceList } from './SourceList';
import { ConfidenceIcon } from './ConfidenceIcon';
import { HoverTooltip } from './HoverTooltip';
import { DetailModal } from './DetailModal';
import { classifyConfidenceLevel } from '../rag/verifier';
import { theme } from '../styles/theme';

interface MessageBubbleProps {
  message: ChatMessage;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  const isUser = message.role === 'user';
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const iconRef = useRef<HTMLDivElement>(null);

  const hasVerification = !isUser && message.verification !== undefined;
  const isLoading = hasVerification && message.verification === null;
  const verificationResult = hasVerification && message.verification !== null ? message.verification : null;
  const level = isLoading ? null : verificationResult ? classifyConfidenceLevel(verificationResult) : null;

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
        padding: hasVerification ? '10px 36px 10px 14px' : '10px 14px',
        maxWidth: '75%',
        fontSize: '14px',
        lineHeight: '1.5',
        position: 'relative',
      };

  const handleIconClick = () => {
    if (level === 'orange' || level === 'red') {
      setModalOpen(true);
    }
  };

  return (
    <div style={bubbleStyle}>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{message.content}</p>
      {!isUser && message.sources && message.sources.length > 0 && (
        <SourceList sources={message.sources} />
      )}
      {hasVerification && (
        <div ref={iconRef}>
          <ConfidenceIcon
            level={level}
            onHoverStart={() => setTooltipVisible(true)}
            onHoverEnd={() => setTooltipVisible(false)}
            onClick={handleIconClick}
          />
          {verificationResult && level && (
            <>
              <HoverTooltip
                result={verificationResult}
                level={level}
                anchorRef={iconRef as React.RefObject<HTMLElement>}
                visible={tooltipVisible}
              />
              <DetailModal
                result={verificationResult}
                level={level}
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                returnFocusRef={iconRef as React.RefObject<HTMLElement>}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};
