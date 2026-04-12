export type { Language } from '../shared/types';

export interface Translations {
  appTitle: string;
  queryPlaceholder: string;
  sendButton: string;
  searchingDocuments: string;
  pipelineActivity: string;
  semanticSearch: string;
  reranking: string;
  generatingAnswer: string;
  suggestedQuestions: string;
  askToGetStarted: string;
  storeNotFound: string;
  storeCorrupted: string;
  storeLoadFailed: string;
  missingApiKey: string;
  loadingStore: string;
  frStoreNotFound: string;
  pipelineEmpty: string;
  semanticSearchDesc: string;
  rerankingDesc: string;
  generatingAnswerDesc: string;
  confidenceGreen: string;
  confidenceOrange: string;
  confidenceRed: string;
  verificationErrors: string;
  verificationInaccuracies: string;
  sourceGrounding: string;
  groundingStrong: string;
  groundingModerate: string;
  groundingWeak: string;
  detailModalTitle: string;
  detailModalClose: string;
  verifying: string;
  verifyStepLabel: string;
  verifyStepDesc: string;
  chunkScoresHeading: string;
  noIssuesFound: string;
}

import type { Language } from '../shared/types';

export const translations: Record<Language, Translations> = {
  en: {
    appTitle: 'DefTech RAG Assistant',
    queryPlaceholder: 'Ask a question about your documents...',
    sendButton: 'Send',
    searchingDocuments: 'Searching documents...',
    pipelineActivity: 'Pipeline Activity',
    semanticSearch: 'Semantic Search',
    reranking: 'Reranking',
    generatingAnswer: 'Generating Answer',
    suggestedQuestions: 'Suggested questions',
    askToGetStarted: 'Ask a question to get started.',
    storeNotFound: 'Vector store not found. Please run `npm run ingest` first.',
    storeCorrupted: 'Vector store is corrupted. Please re-run `npm run ingest`.',
    storeLoadFailed: 'Failed to load vector store.',
    missingApiKey: 'Missing API key. Please set VITE_COHERE_API_KEY in your .env file.',
    loadingStore: 'Loading store...',
    frStoreNotFound: 'French vector store not found. Please run `npm run ingest` to generate it.',
    pipelineEmpty: 'Pipeline steps will appear here as you ask questions.',
    semanticSearchDesc: 'Embedding query & searching vector store',
    rerankingDesc: 'Scoring chunks with Cohere Rerank',
    generatingAnswerDesc: 'Synthesising response with Command model',
    confidenceGreen: 'High confidence',
    confidenceOrange: 'Medium confidence',
    confidenceRed: 'Low confidence',
    verificationErrors: 'Errors',
    verificationInaccuracies: 'Inaccuracies',
    sourceGrounding: 'Source grounding',
    groundingStrong: 'strong',
    groundingModerate: 'moderate',
    groundingWeak: 'weak',
    detailModalTitle: 'Verification Details',
    detailModalClose: 'Close',
    verifying: 'Verifying…',
    verifyStepLabel: 'Verification',
    verifyStepDesc: 'Checking response against sources',
    chunkScoresHeading: 'Per-chunk relevance scores',
    noIssuesFound: 'No issues found',
  },
  fr: {
    appTitle: 'Assistant RAG DefTech',
    queryPlaceholder: 'Posez une question sur vos documents\u00a0...',
    sendButton: 'Envoyer',
    searchingDocuments: 'Recherche dans les documents\u00a0...',
    pipelineActivity: 'Activité du pipeline',
    semanticSearch: 'Recherche sémantique',
    reranking: 'Reclassement',
    generatingAnswer: 'Génération de la réponse',
    suggestedQuestions: 'Questions suggérées',
    askToGetStarted: 'Posez une question pour commencer.',
    storeNotFound: 'Magasin de vecteurs introuvable. Veuillez exécuter `npm run ingest` d\'abord.',
    storeCorrupted: 'Le magasin de vecteurs est corrompu. Veuillez relancer `npm run ingest`.',
    storeLoadFailed: 'Échec du chargement du magasin de vecteurs.',
    missingApiKey: 'Clé API manquante. Veuillez définir VITE_COHERE_API_KEY dans votre fichier .env.',
    loadingStore: 'Chargement du magasin\u00a0...',
    frStoreNotFound: 'Magasin de vecteurs français introuvable. Veuillez exécuter `npm run ingest` pour le générer.',
    pipelineEmpty: 'Les étapes du pipeline apparaîtront ici lorsque vous poserez des questions.',
    semanticSearchDesc: 'Encodage de la requête et recherche dans le magasin de vecteurs',
    rerankingDesc: 'Évaluation des passages avec Cohere Rerank',
    generatingAnswerDesc: 'Synthèse de la réponse avec le modèle Command',
    confidenceGreen: 'Confiance élevée',
    confidenceOrange: 'Confiance moyenne',
    confidenceRed: 'Confiance faible',
    verificationErrors: 'Erreurs',
    verificationInaccuracies: 'Inexactitudes',
    sourceGrounding: 'Ancrage des sources',
    groundingStrong: 'fort',
    groundingModerate: 'modéré',
    groundingWeak: 'faible',
    detailModalTitle: 'Détails de la vérification',
    detailModalClose: 'Fermer',
    verifying: 'Vérification…',
    verifyStepLabel: 'Vérification',
    verifyStepDesc: 'Vérification de la réponse par rapport aux sources',
    chunkScoresHeading: 'Scores de pertinence par passage',
    noIssuesFound: 'Aucun problème détecté',
  },
};
