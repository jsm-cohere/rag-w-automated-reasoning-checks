import React, { useEffect, useState } from 'react';
import { ChatMessage, VectorStore, VectorStoreError } from './shared/types';
import { loadVectorStore } from './shared/vectorStore';
import { runQuery } from './rag/ragPipeline';
import { ChatWindow } from './components/ChatWindow';
import { QueryInput } from './components/QueryInput';
import { ErrorBanner } from './components/ErrorBanner';
import { LoadingIndicator } from './components/LoadingIndicator';
import { theme } from './styles/theme';

const App: React.FC = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [store, setStore] = useState<VectorStore | null>(null);
  const [storeLoading, setStoreLoading] = useState(true);

  const apiKey = import.meta.env.VITE_COHERE_API_KEY as string | undefined;

  useEffect(() => {
    if (!apiKey) {
      setError('Missing API key. Please set VITE_COHERE_API_KEY in your .env file.');
      setStoreLoading(false);
      return;
    }

    loadVectorStore('/vector-store.json')
      .then((loaded) => {
        setStore(loaded);
        setStoreLoading(false);
      })
      .catch((err: unknown) => {
        if (err instanceof VectorStoreError) {
          const msg = err.message.toLowerCase();
          if (msg.includes('not found')) {
            setError('Vector store not found. Please run `npm run ingest` first.');
          } else if (msg.includes('malformed')) {
            setError('Vector store is corrupted. Please re-run `npm run ingest`.');
          } else {
            setError(err.message);
          }
        } else {
          setError('Failed to load vector store.');
        }
        setStoreLoading(false);
      });
  }, []);

  const handleQuery = async (query: string) => {
    if (!store || !apiKey) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    try {
      const result = await runQuery(query, store, apiKey);
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: result.answer,
        sources: result.sources,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : 'An unexpected error occurred.';
      const errorMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: text,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: theme.bg,
        color: theme.textPrimary,
      }}
    >
      <header
        style={{
          flexShrink: 0,
          padding: '14px 20px',
          background: 'linear-gradient(135deg, #0d1117 0%, #161b22 100%)',
          borderBottom: `1px solid ${theme.border}`,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: '18px',
            fontWeight: 700,
            background: theme.accentGradient,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}
        >
          DefTech RAG Assistant
        </h1>
      </header>

      {error ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
        >
          <ErrorBanner message={error} />
        </div>
      ) : storeLoading ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LoadingIndicator />
        </div>
      ) : (
        <>
          <ChatWindow messages={messages} isLoading={isLoading} />
          <QueryInput onSubmit={handleQuery} isLoading={isLoading} />
        </>
      )}
    </div>
  );
};

export default App;
