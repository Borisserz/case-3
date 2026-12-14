/** pdf.js 4 worker URL — always `.js` so nginx/Alpine MIME cannot break module load. */

/** Served from `public/pdf.worker.min.js` (copied from pdfjs-dist on Vite start/build). */
export const PDF_WORKER_SRC = `${import.meta.env.BASE_URL}pdf.worker.min.js`;
