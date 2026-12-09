import { describe, expect, it } from 'vitest'
import { dataUrlToFile, isImageDataUrl } from '~/utils/api'

describe('isImageDataUrl', () => {
  it('accepts an image with content', () => {
    expect(isImageDataUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true)
    expect(isImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
  })

  it('refuses what a failed canvas gives, and anything that is not an image', () => {
    expect(isImageDataUrl('data:,')).toBe(false)
    expect(isImageDataUrl('data:image/jpeg;base64,')).toBe(false)
    expect(isImageDataUrl('data:text/plain;base64,aGk=')).toBe(false)
    expect(isImageDataUrl('')).toBe(false)
  })
})

describe('dataUrlToFile', () => {
  it('decodes the image into a file named after its type', async () => {
    const file = await dataUrlToFile('data:image/jpeg;base64,aGVsbG8=', 'patient-1')
    expect(file.name).toBe('patient-1.jpeg')
    expect(file.type).toBe('image/jpeg')
    expect(await file.text()).toBe('hello')
  })

  it('keeps a given extension', async () => {
    expect((await dataUrlToFile('data:image/png;base64,aGk=', 'tooth.png')).name).toBe('tooth.png')
  })

  it('rejects an empty or unreadable capture instead of uploading it', async () => {
    await expect(dataUrlToFile('data:,')).rejects.toThrow("couldn't be read")
    await expect(dataUrlToFile('data:image/jpeg;base64,a*b')).rejects.toThrow("couldn't be read")
  })
})
