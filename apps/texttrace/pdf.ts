import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// The worker is bundled from the same package version as the API and resolved
// relative to the page, so it works under a repository subpath.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfPageText = { page: number; text: string | null; error?: string };

export async function readPdfText(data: Uint8Array): Promise<{ pages: PdfPageText[]; pageCount: number }> {
  const task = pdfjs.getDocument({ data: data.slice() });
  try {
    const doc = await task.promise;
    const pages: PdfPageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      try {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const text = content.items.map((i) => ('str' in i ? i.str : '')).join(' ');
        pages.push({ page: n, text });
      } catch (e) {
        pages.push({ page: n, text: null, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return { pages, pageCount: doc.numPages };
  } finally {
    await task.destroy(); // v6: destroy the loading task, not the document proxy
  }
}

export async function renderPdfPage(data: Uint8Array, pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
  const task = pdfjs.getDocument({ data: data.slice() });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.2 });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const canvasContext = canvas.getContext('2d');
    if (!canvasContext) throw new Error('Canvas is unavailable');
    await page.render({ canvas, canvasContext, viewport }).promise;
  } finally {
    await task.destroy();
  }
}
