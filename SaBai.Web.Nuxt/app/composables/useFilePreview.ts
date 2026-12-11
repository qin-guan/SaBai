import type { PreviewFile } from '~/utils/filePreview'

/**
 * The in-app preview of images and PDFs (`FilePreviewDialog`, mounted once in
 * the default layout). Any file link opens it with `previewOnClick`; several
 * files (a message's attachments, a patient's files) can be paged through.
 */
const state = shallowRef<{ files: PreviewFile[], index: number } | null>(null)

/** Shows `files[index]` in the preview dialog. */
export function openFilePreview(files: PreviewFile | readonly PreviewFile[], index = 0) {
  const list = Array.isArray(files) ? [...files] : [files as PreviewFile]
  if (list.length)
    state.value = { files: list, index: Math.min(Math.max(index, 0), list.length - 1) }
}

/**
 * Click handler for a link to a file: a plain click opens the preview on
 * `file`; a modified click (new tab, download) is left to the browser, as is
 * a file that cannot be previewed (`file` null). `among` lists the files to
 * page through, `file` included.
 */
export function previewOnClick(event: MouseEvent, file: PreviewFile | null | undefined, among?: readonly (PreviewFile | null)[]) {
  if (!file || !isPlainClick(event))
    return
  event.preventDefault()
  const files = (among ?? []).filter((x): x is PreviewFile => !!x)
  const index = files.indexOf(file)
  if (index < 0)
    openFilePreview(file)
  else
    openFilePreview(files, index)
}

export function useFilePreview() {
  const current = computed(() => state.value?.files[state.value.index] ?? null)
  function show(index: number) {
    if (state.value && index >= 0 && index < state.value.files.length)
      state.value = { ...state.value, index }
  }
  return {
    state: readonly(state),
    current,
    show,
    close: () => { state.value = null },
  }
}
