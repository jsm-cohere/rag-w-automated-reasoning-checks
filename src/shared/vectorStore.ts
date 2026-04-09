import { VectorStore, VectorStoreError } from './types';

export async function saveVectorStore(store: VectorStore, filePath: string): Promise<void> {
  const fs = await import('fs');
  await fs.promises.writeFile(filePath, JSON.stringify(store, null, 2), 'utf-8');
}

export async function loadVectorStore(filePath: string): Promise<VectorStore> {
  if (typeof window === 'undefined') {
    // Node.js environment
    let raw: string;
    try {
      const fs = await import('fs');
      raw = await fs.promises.readFile(filePath, 'utf-8');
    } catch (err: unknown) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code === 'ENOENT') {
        throw new VectorStoreError(`Vector store file not found: ${filePath}`);
      }
      throw new VectorStoreError(`Failed to read vector store: ${(err as Error).message}`);
    }

    try {
      return JSON.parse(raw) as VectorStore;
    } catch {
      throw new VectorStoreError(`Vector store JSON is malformed: ${filePath}`);
    }
  } else {
    // Browser environment
    let response: Response;
    try {
      response = await fetch(filePath);
      if (!response.ok) {
        throw new VectorStoreError(`Vector store file not found: ${filePath} (HTTP ${response.status})`);
      }
    } catch (err: unknown) {
      if (err instanceof VectorStoreError) throw err;
      throw new VectorStoreError(`Failed to fetch vector store: ${(err as Error).message}`);
    }

    try {
      return (await response.json()) as VectorStore;
    } catch {
      throw new VectorStoreError(`Vector store JSON is malformed: ${filePath}`);
    }
  }
}
