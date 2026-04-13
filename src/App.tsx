import React, { useEffect, useState } from 'react';
import { ChatMessage, VectorStore, VectorStoreError, QueryTrace, StepStatus } from './shared/types';
import type { PolicyFile } from './shared/policySchema';
import { loadVectorStore } from './shared/vectorStore';
import { runQuery } from './rag/ragPipeline';
import { verify } from './rag/verifier';
import { ChatWindow } from './components/ChatWindow';
import { QueryInput } from './components/QueryInput';
import { ErrorBanner } from './components/ErrorBanner';
import { LoadingIndicator } from './components/LoadingIndicator';
import { PipelinePanel } from './components/PipelinePanel';
import { LanguageToggle } from './components/LanguageToggle';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { theme } from './styles/theme';

const INITIAL_STEPS = [
  { id: 'embed',    label: 'Semantic Search',   status: 'pending' as StepStatus },
  { id: 'rerank',   label: 'Reranking',          status: 'pending' as StepStatus },
  { id: 'generate', label: 'Generating Answer',  status: 'pending' as StepStatus },
  { id: 'verify',   label: 'Verification',       status: 'pending' as StepStatus },
];

function querySnippet(q: string): string {
  const words = q.trim().split(/\s+/).slice(0, 7).join(' ');
  return words.length < q.trim().length ? words + '…' : words;
}

const AppContent: React.FC = () => {
  const { language, t } = useLanguage();

  const [messages, setMessages]       = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading]     = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [store, setStore]             = useState<VectorStore | null>(null);
  const [storeLoading, setStoreLoading] = useState(true);
  const [traces, setTraces]           = useState<QueryTrace[]>([]);
  const [panelOpen, setPanelOpen]     = useState(true);
  const [policy, setPolicy]           = useState<PolicyFile | null>(null);

  const apiKey = import.meta.env.VITE_COHERE_API_KEY as string | undefined;

  useEffect(() => {
    if (!apiKey) {
      setError(t('missingApiKey'));
      setStoreLoading(false);
      return;
    }
    setStore(null);
    setStoreLoading(true);
    setError(null);

    const storePath = language === 'fr' ? '/vector-store-fr.json' : '/vector-store.json';
    loadVectorStore(storePath)
      .then(loaded => { setStore(loaded); setStoreLoading(false); })
      .catch((err: unknown) => {
        if (err instanceof VectorStoreError) {
          const msg = err.message.toLowerCase();
          if (language === 'fr' && msg.includes('not found')) {
            setError(t('frStoreNotFound'));
          } else {
            setError(
              msg.includes('not found')
                ? t('storeNotFound')
                : msg.includes('malformed')
                ? t('storeCorrupted')
                : err.message,
            );
          }
        } else {
          setError(t('storeLoadFailed'));
        }
        setStoreLoading(false);
      });

    fetch('/policy.json')
      .then(res => { if (res.ok) return res.json(); throw new Error('not found'); })
      .then(json => setPolicy(json as PolicyFile))
      .catch(() => setPolicy(null));
  }, [language]);

  const handleQuery = async (query: string) => {
    if (!store || !apiKey) return;

    // Add user message
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      timestamp: new Date(),
    }]);
    setIsLoading(true);

    // Create a new trace for this query
    const traceId = crypto.randomUUID();
    const newTrace: QueryTrace = {
      id: traceId,
      querySnippet: querySnippet(query),
      steps: INITIAL_STEPS.map(s => ({ ...s })),
    };
    setTraces(prev => [...prev, newTrace]);
    if (!panelOpen) setPanelOpen(true);

    const updateStep = (stepId: string, status: StepStatus, detail?: string) => {
      setTraces(prev => prev.map(t =>
        t.id !== traceId ? t : {
          ...t,
          steps: t.steps.map(s => s.id === stepId ? { ...s, status, detail } : s),
        }
      ));
    };

    try {
      const result = await runQuery(query, store, apiKey, language, updateStep);

      const assistantId = crypto.randomUUID();
      setMessages(prev => [...prev, {
        id: assistantId,
        role: 'assistant',
        content: result.answer,
        sources: result.sources,
        verification: null,  // loading state
        timestamp: new Date(),
      }]);

      // Async verification — fire and forget (but update state when done)
      updateStep('verify', 'loading');
      verify(result.answer, result.rerankedChunks ?? [], apiKey, policy ?? undefined)
        .then(verificationResult => {
          setMessages(prev => prev.map(m =>
            m.id === assistantId ? { ...m, verification: verificationResult } : m
          ));
          updateStep('verify', 'done', `Confidence: ${verificationResult.confidenceLevel}`);
        })
        .catch(err => {
          console.error('Verification failed:', err);
          setMessages(prev => prev.map(m =>
            m.id === assistantId ? { ...m, verification: {
              errors: [],
              inaccuracies: [],
              groundingScore: 0,
              groundingQuality: 'weak' as const,
              chunkScores: [],
              confidenceLevel: 'green' as const,
            }} : m
          ));
          updateStep('verify', 'error', 'Verification failed');
        });
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: text,
        timestamp: new Date(),
      }]);
      // Mark current loading step as error
      setTraces(prev => prev.map(t =>
        t.id !== traceId ? t : {
          ...t,
          steps: t.steps.map(s => s.status === 'loading' ? { ...s, status: 'error' } : s),
        }
      ));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: theme.bg, color: theme.textPrimary }}>
      {/* Header */}
      <header style={{ flexShrink: 0, padding: '14px 20px', background: 'linear-gradient(135deg, #0d1117 0%, #161b22 100%)', borderBottom: `1px solid ${theme.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 700, background: theme.accentGradient, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>
          {t('appTitle')}
        </h1>
        <LanguageToggle />
      </header>

      {/* Body */}
      {error ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
          <ErrorBanner message={error} />
        </div>
      ) : storeLoading ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <LoadingIndicator />
        </div>
      ) : (
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Chat area */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <ChatWindow messages={messages} isLoading={isLoading} />
            <QueryInput onSubmit={handleQuery} isLoading={isLoading} />
          </div>

          {/* Pipeline panel */}
          <PipelinePanel
            traces={traces}
            isOpen={panelOpen}
            onToggle={() => setPanelOpen(o => !o)}
          />
        </div>
      )}
    </div>
  );
};

const App: React.FC = () => {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
};

export default App;
