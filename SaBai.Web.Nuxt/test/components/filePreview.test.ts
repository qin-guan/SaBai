import { describe, expect, it } from 'vitest'
import type { PreviewFile } from '~/utils/filePreview'

const image: PreviewFile = { url: '/api/files/1/content', name: 'xray.png', kind: 'image' }
const pdf: PreviewFile = { url: '/api/files/2/content', name: 'letter.pdf', kind: 'pdf' }

function click(init: MouseEventInit = {}) {
  return new MouseEvent('click', { button: 0, cancelable: true, ...init })
}

describe('previewOnClick', () => {
  it('opens the preview on the clicked file, with the others to page through', () => {
    const { state, current, show, close } = useFilePreview()
    const event = click()
    // A Word document (null) sits between them in the list: it is not paged through.
    previewOnClick(event, pdf, [image, null, pdf])
    expect(event.defaultPrevented).toBe(true)
    expect(state.value?.files).toEqual([image, pdf])
    expect(current.value).toEqual(pdf)

    show(0)
    expect(current.value).toEqual(image)
    show(-1)
    show(2)
    expect(current.value).toEqual(image)

    close()
    expect(current.value).toBeNull()
  })

  it('leaves a modified click, and a file that cannot be previewed, to the browser', () => {
    const { current } = useFilePreview()
    for (const event of [click({ ctrlKey: true }), click({ metaKey: true }), click({ button: 1 })]) {
      previewOnClick(event, image, [image])
      expect(event.defaultPrevented).toBe(false)
    }
    const event = click()
    previewOnClick(event, null, [image])
    expect(event.defaultPrevented).toBe(false)
    expect(current.value).toBeNull()
  })

  it('opens a file on its own when it is not in the list', () => {
    const { state, close } = useFilePreview()
    previewOnClick(click(), pdf)
    expect(state.value).toEqual({ files: [pdf], index: 0 })
    close()
  })
})
