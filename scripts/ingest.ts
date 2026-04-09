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

  console.log(`Parsed ${docs.length} document(s). Chunking...`);
  const allChunks: Chunk[] = [];
  for (const doc of docs) {
    const chunks = chunkText(doc.text, doc.filename);
    allChunks.push(...chunks);
  }
  console.log(`Created ${allChunks.length} chunk(s). Embedding...`);

  const embeddedChunks = await embedChunks(allChunks, apiKey);

  const store: VectorStore = {
    version: '1.0',
    createdAt: new Date().toISOString(),
    chunks: embeddedChunks,
  };

  const publicDir = path.dirname(VECTOR_STORE_PATH);
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  await saveVectorStore(store, VECTOR_STORE_PATH);

  console.log(`Ingestion complete. ${embeddedChunks.length} chunks written to public/vector-store.json`);
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
