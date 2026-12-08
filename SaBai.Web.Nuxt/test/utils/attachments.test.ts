import { describe, expect, it } from 'vitest'
import { formatFileSize, imageFileError, MAX_UPLOAD_BYTES, uploadFileError } from '~/utils/attachments'

describe('uploadFileError', () => {
  it('accepts PDF, JPEG, PNG and DOCX up to 25 MB', () => {
    for (const name of ['scan.pdf', 'xray.JPG', 'photo.jpeg', 'tooth.png', 'report.docx'])
      expect(uploadFileError({ name, size: 1000 })).toBeNull()
    expect(uploadFileError({ name: 'big.pdf', size: MAX_UPLOAD_BYTES })).toBeNull()
  })

  it('says why a file is refused', () => {
    expect(uploadFileError({ name: 'empty.pdf', size: 0 })).toContain('empty')
    expect(uploadFileError({ name: 'big.pdf', size: MAX_UPLOAD_BYTES + 1 })).toContain('too large')
    expect(uploadFileError({ name: 'sheet.xlsx', size: 10 })).toContain('only upload PDF, JPEG, PNG and DOCX')
    expect(uploadFileError({ name: 'noext', size: 10 })).toContain('only upload PDF')
    expect(uploadFileError({ name: `${'a'.repeat(256)}.pdf`, size: 10 })).toContain('too long')
    expect(uploadFileError({ name: '  ', size: 10 })).toContain('no name')
  })
})

describe('formatFileSize', () => {
  it('uses B, KB and MB', () => {
    expect(formatFileSize(12)).toBe('12 B')
    expect(formatFileSize(2048)).toBe('2 KB')
    expect(formatFileSize(1_572_864)).toBe('1.5 MB')
    // The API types the size as a bigint.
    expect(formatFileSize(BigInt(3072))).toBe('3 KB')
    expect(formatFileSize(-1)).toBe('')
  })
})

describe('imageFileError', () => {
  it('accepts JPEG and PNG up to 25 MB', () => {
    for (const name of ['mouth.jpg', 'mouth.JPEG', 'mouth.png'])
      expect(imageFileError({ name, size: 1000 })).toBeNull()
    expect(imageFileError({ name: 'big.png', size: MAX_UPLOAD_BYTES })).toBeNull()
  })

  it('refuses documents and other files that uploadFileError would take', () => {
    expect(imageFileError({ name: 'report.pdf', size: 10 })).toContain('JPEG or PNG image')
    expect(imageFileError({ name: 'report.docx', size: 10 })).toContain('JPEG or PNG image')
    expect(imageFileError({ name: 'noext', size: 10 })).toContain('JPEG or PNG image')
  })

  it('says why an image is refused', () => {
    expect(imageFileError({ name: 'empty.png', size: 0 })).toContain('empty')
    expect(imageFileError({ name: 'big.png', size: MAX_UPLOAD_BYTES + 1 })).toContain('too large')
    expect(imageFileError({ name: '  ', size: 10 })).toContain('no name')
  })
})
