/**
 * Location: src/agents/ingestManager/tools/services/PdfJsLoader.ts
 * Purpose: Reuse Obsidian's PDF engine and its matching local worker.
 *
 * A second PDF.js copy adds more than 500 KB to main.js and needs a worker
 * download. Obsidian's public loader supplies both. Defer loading until needed.
 */

import { loadPdfJs as loadObsidianPdfJs } from 'obsidian';

// Type-only: this package must not enter the production bundle.
type PdfJsModule = Pick<typeof import('pdfjs-dist/legacy/build/pdf.mjs'), 'getDocument'>;

let pdfJsModulePromise: Promise<PdfJsModule> | null = null;

export async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = loadObsidianPdfJs()
      .then((pdfjsLib: unknown) => {
        if (typeof pdfjsLib !== 'object' || pdfjsLib === null ||
            !('getDocument' in pdfjsLib) || typeof pdfjsLib.getDocument !== 'function') {
          throw new Error('Obsidian could not load its PDF engine.');
        }
        return pdfjsLib as PdfJsModule;
      })
      .catch((error: unknown) => {
        // A temporary failure must not poison later ingestion attempts.
        pdfJsModulePromise = null;
        throw error;
      });
  }
  return pdfJsModulePromise;
}
