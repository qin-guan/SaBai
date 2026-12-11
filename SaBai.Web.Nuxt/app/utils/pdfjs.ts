import type * as PdfJs from 'pdfjs-dist/legacy/build/pdf.mjs'

/**
 * PDF.js, loaded on the first PDF preview (it is large, so it stays out of the
 * app's main code). The legacy build is used because clinic tablets are not
 * always on a current browser. PDFs are drawn by PDF.js rather than the
 * browser's own viewer, which mobile browsers do not offer inside a page.
 */
let loading: Promise<typeof PdfJs> | undefined

/** Where nuxt.config.ts serves PDF.js's own data files from. */
const ASSETS = '/pdfjs'

export function loadPdfjs(): Promise<typeof PdfJs> {
  loading ??= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    return pdfjs
  })
  // A failed load (offline before the code was cached) is tried again next time.
  loading.catch(() => { loading = undefined })
  return loading
}

/**
 * Opens a PDF from its bytes. The data files are what scans and older PDFs
 * need: image decoders (JBIG2, JPEG 2000), the standard fonts a PDF may not
 * embed, and character maps for East Asian text.
 */
export async function openPdf(data: ArrayBuffer) {
  const pdfjs = await loadPdfjs()
  return pdfjs.getDocument({
    data: new Uint8Array(data),
    wasmUrl: `${ASSETS}/wasm/`,
    standardFontDataUrl: `${ASSETS}/standard_fonts/`,
    cMapUrl: `${ASSETS}/cmaps/`,
    iccUrl: `${ASSETS}/iccs/`,
  })
}
