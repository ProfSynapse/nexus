/**
 * Location: src/agents/ingestManager/tools/services/PdfTextExtractor.ts
 * Purpose: Extract text content from PDF pages using Obsidian's PDF.js API.
 * This is the default (free) PDF mode — no LLM API calls needed.
 *
 * Used by: IngestionPipelineService (text mode)
 * Dependencies: Obsidian's public loadPdfJs API
 */

import { PdfPageContent } from '../../types';
import { loadPdfJs } from './PdfJsLoader';

/**
 * Extract text from all pages of a PDF file.
 * Uses the same PDF engine and worker as Obsidian's PDF viewer.
 */
export async function extractPdfText(pdfData: ArrayBuffer): Promise<PdfPageContent[]> {
  const pdfjsLib = await loadPdfJs();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfData),
  });

  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const pages: PdfPageContent[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();

    // Reconstruct text from items, preserving line breaks via hasEOL
    let text = '';
    for (const item of textContent.items) {
      if ('str' in item) {
        text += item.str;
        if ('hasEOL' in item && item.hasEOL) {
          text += '\n';
        }
      }
    }

    pages.push({
      pageNumber: i,
      text: text.trim(),
    });
  }

  return pages;
}
