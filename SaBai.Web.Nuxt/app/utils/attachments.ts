/**
 * Rules for files uploaded to `POST /files`, checked here first so a bad pick is
 * explained before anything is sent. The API repeats every check (it reads the
 * type from the file's bytes and ignores the browser's).
 */

/** 25 MB, as `StoredFile.MaxBytes` in the API. */
export const MAX_UPLOAD_BYTES = 26_214_400

/** Extensions the API accepts, by file type: PDF, JPEG, PNG and DOCX. */
export const UPLOAD_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.docx'] as const

/** For an `<input type="file" accept>`. */
export const UPLOAD_ACCEPT = UPLOAD_EXTENSIONS.join(',')

export const UPLOAD_TYPES_HINT = 'PDF, JPEG, PNG or DOCX, up to 25 MB'

/** "1.4 MB", "820 KB", "12 B". */
export function formatFileSize(bytes: number | bigint): string {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size < 0)
    return ''
  if (size < 1024)
    return `${size} B`
  if (size < 1024 * 1024)
    return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

/** Why a picked file cannot be uploaded, or null when it can. */
export function uploadFileError(file: { name: string, size: number }): string | null {
  const name = file.name.trim()
  if (!name)
    return 'The file has no name.'
  if (name.length > 255)
    return `${name} - The file name is too long.`
  if (file.size === 0)
    return `${name} - The file is empty.`
  if (file.size > MAX_UPLOAD_BYTES)
    return `${name} - The file is too large (${formatFileSize(file.size)}). The limit is 25 MB.`
  const lower = name.toLowerCase()
  if (!UPLOAD_EXTENSIONS.some(extension => lower.endsWith(extension)))
    return `${name} - You can only upload PDF, JPEG, PNG and DOCX files.`
  return null
}

/** Extensions for an image picked for the dental mouth photo: JPEG or PNG. */
export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png'] as const

/** For an `<input type="file" accept>` that takes images only. */
export const IMAGE_ACCEPT = IMAGE_EXTENSIONS.join(',')

export const IMAGE_TYPES_HINT = 'JPEG or PNG, up to 25 MB'

/** Like `uploadFileError`, but only JPEG and PNG images are allowed. */
export function imageFileError(file: { name: string, size: number }): string | null {
  const name = file.name.trim()
  const lower = name.toLowerCase()
  // A nameless file gets the shared message; a document (PDF, DOCX) is allowed there but not here.
  if (name && !IMAGE_EXTENSIONS.some(extension => lower.endsWith(extension)))
    return `${name} - Use a JPEG or PNG image.`
  return uploadFileError(file)
}

/**
 * Copies a picked file's bytes into memory and returns a `File` backed by them.
 *
 * Safari hands out picked files (above all photos from the iOS library, which
 * it converts first) as temporary files that it may delete once the
 * `<input type="file">` is cleared or removed, after which sending the file
 * fails with "Load failed". Call this before clearing the input and upload the
 * copy. A file over the upload limit is returned as it is: it is refused
 * before anything is sent, so there is no point in loading it.
 *
 * Rejects when the file can no longer be read.
 */
export async function readPickedFile(file: File): Promise<File> {
  if (file.size > MAX_UPLOAD_BYTES)
    return file
  const bytes = await file.arrayBuffer()
  return new File([bytes], file.name, { type: file.type, lastModified: file.lastModified })
}

/** A name for a photo taken with the camera, e.g. "photo-20261202-143005.jpg", so photos sort by when they were taken. */
export function photoFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `photo-${day}-${time}.jpg`
}
