import { cleanKhmerText } from './khmer'

/**
 * Helpers for the Scan Face page: how a match is shown, and the live camera
 * checks ("Good light", "Holding still") worked out from tiny frame samples.
 */

const KHMER_RUN_RE = /[\p{Script=Khmer}​-‍]+(?:\s+[\p{Script=Khmer}​-‍]+)*/gu

/**
 * Splits a name that holds both scripts (e.g. "Sokha Chan សុខា ចាន់") so the
 * Latin part can be shown first and the Khmer part beside it in a lighter
 * weight. A name in one script only comes back whole as `primary`.
 */
export function splitLatinKhmerName(name: string | null | undefined): { primary: string, khmer: string } {
  const cleaned = cleanKhmerText(name)
  const khmer = (cleaned.match(KHMER_RUN_RE) ?? []).map(s => s.trim()).filter(Boolean).join(' ')
  const latin = cleaned
    .replace(KHMER_RUN_RE, ' ')
    // Brackets or separators left empty once the Khmer is taken out: "Sokha (សុខា)" → "Sokha".
    .replace(/[([{]\s*[)\]}]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s/|,;:-]+|[\s/|,;:-]+$/g, '')
  if (!latin || !khmer)
    return { primary: cleaned, khmer: '' }
  return { primary: latin, khmer }
}

/** "Mar 2026": the month and year a photo was taken or a visit happened. */
export function formatMonthYear(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

/** Similarity (0–1) as a whole percentage, as staff see it. */
export function matchPercent(similarity: number): number {
  return Math.round(Math.min(1, Math.max(0, similarity)) * 100)
}

/** "Last visit Mar 2026 · 3 visits", or what is known of it. */
export function describeVisitHistory(lastVisitDate: string | null | undefined, visitCount: number | null | undefined): string {
  if (visitCount === 0 || (!lastVisitDate && visitCount == null))
    return 'No previous visits'
  const parts: string[] = []
  if (lastVisitDate)
    parts.push(`Last visit ${formatMonthYear(lastVisitDate)}`)
  if (visitCount != null)
    parts.push(`${visitCount} ${visitCount === 1 ? 'visit' : 'visits'}`)
  return parts.join(' · ')
}

/** Mean brightness (0–1) of RGBA pixels, weighted the way eyes see it (Rec. 601 luma). */
export function meanLuma(rgba: ArrayLike<number>): number {
  const pixels = Math.floor(rgba.length / 4)
  if (!pixels)
    return 0
  let sum = 0
  for (let i = 0; i < pixels * 4; i += 4)
    sum += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!
  return sum / pixels / 255
}

/** Mean absolute brightness change (0–1) per pixel between two same-sized RGBA frames. */
export function frameDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const pixels = Math.floor(Math.min(a.length, b.length) / 4)
  if (!pixels)
    return 1
  let sum = 0
  for (let i = 0; i < pixels * 4; i += 4) {
    const la = 0.299 * a[i]! + 0.587 * a[i + 1]! + 0.114 * a[i + 2]!
    const lb = 0.299 * b[i]! + 0.587 * b[i + 1]! + 0.114 * b[i + 2]!
    sum += Math.abs(la - lb)
  }
  return sum / pixels / 255
}

/** Too dark below this mean brightness, washed out above the upper bound. */
export const LIGHT_RANGE = { min: 0.22, max: 0.88 } as const
/** Mean change per pixel between samples under which the picture counts as still. */
export const STILL_THRESHOLD = 0.035

export function isGoodLight(luma: number): boolean {
  return luma >= LIGHT_RANGE.min && luma <= LIGHT_RANGE.max
}

export function isHoldingStill(difference: number): boolean {
  return difference <= STILL_THRESHOLD
}

/**
 * Reads an uploaded image file into a JPEG data URL no larger than `maxSize`
 * pixels a side, so a phone photo of several megabytes is not sent as is.
 */
export async function imageFileToDataUrl(file: File, maxSize = 1280): Promise<string> {
  if (!file.type.startsWith('image/'))
    throw new Error('Choose a photo (JPEG or PNG).')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const context = canvas.getContext('2d')
    context?.drawImage(img, 0, 0, canvas.width, canvas.height)
    const dataUrl = context ? canvas.toDataURL('image/jpeg', 0.85) : ''
    // Safari frees canvas memory only when collected; release it now (see WebcamCapture).
    canvas.width = 0
    canvas.height = 0
    return dataUrl
  }
  finally {
    URL.revokeObjectURL(url)
  }
}
