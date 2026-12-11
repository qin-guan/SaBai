/**
 * Which files can be shown inside the app (`FilePreviewDialog`) instead of
 * being downloaded: JPEG and PNG images, and PDFs. A Word document is always a
 * download. Framework-free so it can be unit-tested.
 */

export type PreviewKind = 'image' | 'pdf'

/** A file the preview dialog can show. */
export interface PreviewFile {
  /** Where the bytes are: an API path, or an object URL of a file not sent yet. */
  url: string
  name: string
  kind: PreviewKind
  sizeBytes?: number | bigint
}

const IMAGE_TYPES = ['image/jpeg', 'image/png']
const IMAGE_NAME = /\.(?:jpe?g|png)$/i
const PDF_NAME = /\.pdf$/i

/**
 * How a file is previewed, or null when it can only be downloaded. The content
 * type decides when there is one (the API reads it from the file's bytes);
 * without one, the name's extension does. For a patient file pass its stored
 * name, whose extension the API sets from the bytes.
 */
export function previewKind(file: { contentType?: string | null, fileName?: string | null }): PreviewKind | null {
  const type = file.contentType?.split(';')[0]!.trim().toLowerCase()
  if (type) {
    if (IMAGE_TYPES.includes(type))
      return 'image'
    return type === 'application/pdf' ? 'pdf' : null
  }
  const name = file.fileName?.trim() ?? ''
  if (IMAGE_NAME.test(name))
    return 'image'
  return PDF_NAME.test(name) ? 'pdf' : null
}

/** The file as the preview dialog takes it, or null when it can only be downloaded. */
export function toPreviewFile(file: {
  url: string
  name: string
  contentType?: string | null
  /** Used for the kind when there is no content type; defaults to `name`. */
  typeName?: string | null
  sizeBytes?: number | bigint
}): PreviewFile | null {
  const kind = previewKind({ contentType: file.contentType, fileName: file.typeName ?? file.name })
  return kind ? { url: file.url, name: file.name, kind, sizeBytes: file.sizeBytes } : null
}

/**
 * Whether a click on a file link should open the preview: a plain primary
 * click. With Ctrl, Cmd, Shift or Alt, or another button, the browser does
 * what the user asked for (new tab, download).
 */
export function isPlainClick(event: Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
}

/** Zoom steps of the preview: 1 fits the file to the dialog. */
export const PREVIEW_ZOOMS = [1, 1.5, 2, 3, 4] as const

/** The next zoom step up or down, staying within the steps. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const index = PREVIEW_ZOOMS.findIndex(x => x >= zoom)
  const from = index < 0 ? PREVIEW_ZOOMS.length - 1 : index
  return PREVIEW_ZOOMS[Math.min(PREVIEW_ZOOMS.length - 1, Math.max(0, from + direction))]!
}

/**
 * The pixel size of a PDF page's canvas: `cssWidth` wide on screen, sharp for
 * the device's pixel ratio (at most 2), and scaled down when that would exceed
 * what mobile browsers allow for one canvas (iOS Safari: about 16.7 million
 * pixels), where the page would come out blank.
 */
export function pdfCanvasScale(
  page: { width: number, height: number },
  cssWidth: number,
  devicePixelRatio: number,
  maxPixels = 12_000_000,
): number {
  if (!(page.width > 0) || !(page.height > 0) || !(cssWidth > 0))
    return 1
  const wanted = (cssWidth / page.width) * Math.min(Math.max(devicePixelRatio || 1, 1), 2)
  const limit = Math.sqrt(maxPixels / (page.width * page.height))
  return Math.min(wanted, limit)
}
