// The files of an exam as pages to look at, just as they are. Nothing in them is read.
import { kindOf, openPdfFile } from './paper-pages.js';
import { openPhoto } from './photo.js';
import { openWord } from './word-file.js';

const PHOTO_SIDE = 2000;

// The page that shows them. from: the page to go back to, when it is not the list of exams.
export const originalPage = (packId, from = '') => `#/file-goc?id=${encodeURIComponent(packId)}${from ? `&ve=${encodeURIComponent(from)}` : ''}`;

// Each gives { count, sizeOf(n), draw(n), close() }. sizeOf: { width, height }, or null when it is only known once the page is drawn. draw: gives a canvas.
function canvasOf({ width, height }) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(width), Math.round(height)];
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

async function pdfPages(file, width) {
  const doc = await openPdfFile(file);
  const open = async (n) => { const page = await doc.getPage(n); return { page, viewport: page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width }) }; };
  return {
    count: doc.numPages,
    sizeOf: async (n) => (await open(n)).viewport,
    async draw(n) {
      const { page, viewport } = await open(n);
      const { canvas, ctx } = canvasOf(viewport);
      await page.render({ canvasContext: ctx, viewport }).promise;
      page.cleanup();
      return canvas;
    },
    close: () => doc.destroy(),
  };
}

async function wordPages(file, width) {
  const doc = await openWord(file, width);
  return {
    count: doc.count,
    sizeOf: async (n) => doc.sizeOf(n),
    async draw(n) { const { canvas, ctx } = canvasOf(doc.sizeOf(n)); await doc.page(n).draw(ctx); return canvas; },
    close: doc.close,
  };
}

const photoPage = (file) => ({ count: 1, sizeOf: async () => null, draw: () => openPhoto(file, PHOTO_SIDE), close() {} });

// All pages of these files, one after the other. width: of a drawn page.
export async function openPages(files, width) {
  const docs = [];
  const close = () => docs.forEach((d) => d.close());
  try {
    for (const file of files) {
      const kind = await kindOf(file);
      if (kind === 'old-word') throw Object.assign(new Error('Old Word file'), { name: 'OldWord' });
      docs.push(kind === 'pdf' ? await pdfPages(file, width) : kind === 'word' ? await wordPages(file, width) : photoPage(file));
    }
  } catch (error) { close(); throw error; }
  const pages = docs.flatMap((doc) => Array.from({ length: doc.count }, (_, i) => [doc, i + 1]));
  return { count: pages.length, sizeOf: (n) => pages[n - 1][0].sizeOf(pages[n - 1][1]), draw: (n) => pages[n - 1][0].draw(pages[n - 1][1]), close };
}
