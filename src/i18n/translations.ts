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
  automatedReasoning: string;
  verdict: string;
  verdictValid: string;
  verdictInvalid: string;
  verdictLowConfidence: string;
  confidenceScoreLabel: string;
  supportingRules: string;
  contradictingRules: string;
  counterexample: string;
  variableAssignments: string;
  premises: string;
  claims: string;
  lowConfidenceExplanation: string;
  validExplanation: string;
  invalidExplanation: string;
  policyRulesChecked: string;
  extractedFacts: string;
  factsFromSources: string;
  claimsFromAnswer: string;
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
    automatedReasoning: 'Automated Reasoning',
    verdict: 'Verdict',
    verdictValid: 'VALID',
    verdictInvalid: 'INVALID',
    verdictLowConfidence: 'LOW CONFIDENCE',
    confidenceScoreLabel: 'Confidence',
    supportingRules: 'Supporting Rules',
    contradictingRules: 'Contradicting Rules',
    counterexample: 'Counterexample',
    variableAssignments: 'Variable Assignments',
    premises: 'Premises',
    claims: 'Claims',
    lowConfidenceExplanation: 'The AI extracted facts from the answer and sources, but the extractions were inconsistent across multiple runs. The formal check could not be completed reliably.',
    validExplanation: 'The answer was checked against policy rules using formal logic (Z3 SMT solver). All claims are consistent with the source documents.',
    invalidExplanation: 'The answer was checked against policy rules using formal logic (Z3 SMT solver). One or more claims contradict the established rules.',
    policyRulesChecked: 'Policy Rules Checked',
    extractedFacts: 'Show extracted facts',
    factsFromSources: 'Facts extracted from source documents',
    claimsFromAnswer: 'Claims extracted from the answer',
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
    automatedReasoning: 'Raisonnement automatisé',
    verdict: 'Verdict',
    verdictValid: 'VALIDE',
    verdictInvalid: 'INVALIDE',
    verdictLowConfidence: 'CONFIANCE FAIBLE',
    confidenceScoreLabel: 'Confiance',
    supportingRules: 'Règles de soutien',
    contradictingRules: 'Règles contradictoires',
    counterexample: 'Contre-exemple',
    variableAssignments: 'Affectations de variables',
    premises: 'Prémisses',
    claims: 'Assertions',
    lowConfidenceExplanation: 'L\'IA a extrait des faits de la réponse et des sources, mais les extractions étaient incohérentes entre les différentes exécutions. La vérification formelle n\'a pas pu être complétée de manière fiable.',
    validExplanation: 'La réponse a été vérifiée par rapport aux règles de politique à l\'aide de la logique formelle (solveur SMT Z3). Toutes les assertions sont cohérentes avec les documents sources.',
    invalidExplanation: 'La réponse a été vérifiée par rapport aux règles de politique à l\'aide de la logique formelle (solveur SMT Z3). Une ou plusieurs assertions contredisent les règles établies.',
    policyRulesChecked: 'Règles de politique vérifiées',
    extractedFacts: 'Afficher les faits extraits',
    factsFromSources: 'Faits extraits des documents sources',
    claimsFromAnswer: 'Assertions extraites de la réponse',
  },
};
