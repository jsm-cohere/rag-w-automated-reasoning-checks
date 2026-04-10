import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { parseDocuments } from '../src/ingestion/documentParser';
import { chunkText } from '../src/ingestion/chunker';
import { embedChunks } from '../src/ingestion/cohereEmbedder';
import { saveVectorStore } from '../src/shared/vectorStore';
import type { Chunk, VectorStore } from '../src/shared/types';

const DOCS_DIR = path.resolve('Docs');
const VECTOR_STORE_PATH = path.resolve('public/vector-store.json');
const VECTOR_STORE_FR_PATH = path.resolve('public/vector-store-fr.json');

async function main(): Promise<void> {
  const apiKey = process.env.VITE_COHERE_API_KEY;
  if (!apiKey) {
    console.error('Error: VITE_COHERE_API_KEY is missing or empty. Add it to your .env file.');
    process.exit(1);
  }

  console.log(`Parsing documents from ${DOCS_DIR}...`);
  const docs = await parseDocuments(DOCS_DIR);

  if (docs.length === 0) {
    console.error('Error: No documents found in Docs/. Add PDF or DOCX files and try again.');
    process.exit(1);
  }

  // Partition documents by fr_ prefix
  const frDocs = docs.filter(d => d.filename.startsWith('fr_'));
  const enDocs = docs.filter(d => !d.filename.startsWith('fr_'));

  console.log(`Parsed ${docs.length} document(s): ${enDocs.length} English, ${frDocs.length} French.`);

  const publicDir = path.dirname(VECTOR_STORE_PATH);
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  // --- English ingestion ---
  if (enDocs.length === 0) {
    console.warn('Warning: No English documents found. Skipping English vector store generation.');
  } else {
    const enChunks: Chunk[] = [];
    for (const doc of enDocs) {
      enChunks.push(...chunkText(doc.text, doc.filename));
    }
    console.log(`Chunked ${enChunks.length} English chunk(s). Embedding with embed-english-v3.0...`);

    const enEmbedded = await embedChunks(enChunks, apiKey, 'embed-english-v3.0');
    const enStore: VectorStore = {
      version: '1.0',
      createdAt: new Date().toISOString(),
      chunks: enEmbedded,
    };
    await saveVectorStore(enStore, VECTOR_STORE_PATH);
    console.log(`${enEmbedded.length} chunks written to public/vector-store.json`);
  }

  // --- French ingestion ---
  if (frDocs.length === 0) {
    console.warn('Warning: No French documents found. Skipping French vector store generation.');
  } else {
    const frChunks: Chunk[] = [];
    for (const doc of frDocs) {
      frChunks.push(...chunkText(doc.text, doc.filename));
    }
    console.log(`Chunked ${frChunks.length} French chunk(s). Embedding with embed-multilingual-v3.0...`);

    const frEmbedded = await embedChunks(frChunks, apiKey, 'embed-multilingual-v3.0');
    const frStore: VectorStore = {
      version: '1.0',
      createdAt: new Date().toISOString(),
      chunks: frEmbedded,
    };
    await saveVectorStore(frStore, VECTOR_STORE_FR_PATH);
    console.log(`${frEmbedded.length} chunks written to public/vector-store-fr.json`);
  }

  console.log('Ingestion complete.');
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
