import { describe, expect, it } from 'vitest'
import { isPlainClick, pdfCanvasScale, previewKind, PREVIEW_ZOOMS, stepZoom, toPreviewFile } from '~/utils/filePreview'

describe('previewKind', () => {
  it('goes by the content type when there is one', () => {
    expect(previewKind({ contentType: 'image/jpeg', fileName: 'x.pdf' })).toBe('image')
    expect(previewKind({ contentType: 'IMAGE/PNG' })).toBe('image')
    expect(previewKind({ contentType: 'application/pdf; charset=binary', fileName: 'scan' })).toBe('pdf')
  })

  it('does not preview a Word document, whatever its name', () => {
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    expect(previewKind({ contentType: docx, fileName: 'letter.pdf' })).toBeNull()
    expect(previewKind({ fileName: 'letter.docx' })).toBeNull()
  })

  it('goes by the extension without a content type', () => {
    expect(previewKind({ fileName: 'xray.JPG' })).toBe('image')
    expect(previewKind({ fileName: 'photo.jpeg' })).toBe('image')
    expect(previewKind({ fileName: 'tooth.png ' })).toBe('image')
    expect(previewKind({ fileName: '0198-abc.pdf' })).toBe('pdf')
    expect(previewKind({ contentType: '', fileName: 'scan.PDF' })).toBe('pdf')
    expect(previewKind({ fileName: 'pdf' })).toBeNull()
    expect(previewKind({})).toBeNull()
  })
})

describe('toPreviewFile', () => {
  it('describes a file the dialog can show', () => {
    expect(toPreviewFile({ url: '/api/files/1/content', name: 'X-ray', typeName: '1.png', sizeBytes: 12n }))
      .toEqual({ url: '/api/files/1/content', name: 'X-ray', kind: 'image', sizeBytes: 12n })
  })

  it('is null for a file that can only be downloaded', () => {
    expect(toPreviewFile({ url: '/api/files/1/content', name: 'scan.pdf', typeName: '1.docx' })).toBeNull()
  })
})

describe('isPlainClick', () => {
  const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }
  it('is a primary click with no modifier', () => {
    expect(isPlainClick(click)).toBe(true)
    expect(isPlainClick({ ...click, button: 1 })).toBe(false)
    for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'] as const)
      expect(isPlainClick({ ...click, [key]: true })).toBe(false)
  })
})

describe('stepZoom', () => {
  it('moves one step and stops at the ends', () => {
    expect(stepZoom(1, 1)).toBe(1.5)
    expect(stepZoom(2, -1)).toBe(1.5)
    expect(stepZoom(1, -1)).toBe(1)
    expect(stepZoom(PREVIEW_ZOOMS.at(-1)!, 1)).toBe(PREVIEW_ZOOMS.at(-1))
  })
})

describe('pdfCanvasScale', () => {
  const a4 = { width: 595, height: 842 }
  it('fills the width at the device pixel ratio, at most 2', () => {
    expect(pdfCanvasScale(a4, 595, 1)).toBeCloseTo(1)
    expect(pdfCanvasScale(a4, 595, 2)).toBeCloseTo(2)
    expect(pdfCanvasScale(a4, 595, 3)).toBeCloseTo(2)
  })

  it('stays under the canvas size mobile browsers allow', () => {
    const scale = pdfCanvasScale(a4, 3600, 2)
    expect(scale * a4.width * scale * a4.height).toBeLessThanOrEqual(12_000_000 + 1)
    expect(scale).toBeLessThan((3600 / 595) * 2)
  })

  it('is 1 for a page or width of no size', () => {
    expect(pdfCanvasScale({ width: 0, height: 0 }, 600, 2)).toBe(1)
    expect(pdfCanvasScale(a4, 0, 2)).toBe(1)
  })
})
