import fs from 'fs';
import path from 'path';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';

export interface ParsedDocument {
  filename: string;
  text: string;
}

export async function parseDocuments(docsDir: string): Promise<ParsedDocument[]> {
  const filenames = fs.readdirSync(docsDir);
  const results: ParsedDocument[] = [];

  for (const filename of filenames) {
    const filePath = path.join(docsDir, filename);
    const ext = path.extname(filename).toLowerCase();

    if (ext === '.pdf') {
      const buffer = fs.readFileSync(filePath);
      const data = await pdfParse(buffer);
      results.push({ filename, text: data.text });
    } else if (ext === '.docx') {
      const buffer = fs.readFileSync(filePath);
      const result = await mammoth.extractRawText({ buffer });
      results.push({ filename, text: result.value });
    } else {
      console.warn(`Skipping unsupported file type: ${filename}`);
    }
  }

  return results;
}
