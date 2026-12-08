import { describe, expect, it } from 'vitest'
import { pickProxyEncoding, shouldCompressProxyResponse } from '../../server/utils/proxyCompression'

describe('proxy compression', () => {
  it('picks Brotli over gzip, and nothing the browser refuses', () => {
    expect(pickProxyEncoding('gzip, deflate, br, zstd')).toBe('br')
    expect(pickProxyEncoding('gzip, deflate')).toBe('gzip')
    expect(pickProxyEncoding('br;q=0, gzip;q=0.5')).toBe('gzip')
    expect(pickProxyEncoding('identity')).toBeUndefined()
    expect(pickProxyEncoding(undefined)).toBeUndefined()
  })

  it('compresses JSON and text, but not binary files, event streams or tiny or empty responses', () => {
    const json = { method: 'GET', status: 200, contentType: 'application/json; charset=utf-8', contentLength: null, cacheControl: null }
    expect(shouldCompressProxyResponse(json)).toBe(true)
    expect(shouldCompressProxyResponse({ ...json, contentType: 'application/problem+json' })).toBe(true)
    expect(shouldCompressProxyResponse({ ...json, contentType: 'text/plain' })).toBe(true)
    expect(shouldCompressProxyResponse({ ...json, status: 401, contentLength: '5000' })).toBe(true)

    expect(shouldCompressProxyResponse({ ...json, contentType: 'text/event-stream' })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, contentType: 'image/jpeg' })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, contentType: 'application/pdf' })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, contentType: null })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, contentLength: '11' })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, status: 304 })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, method: 'HEAD' })).toBe(false)
    expect(shouldCompressProxyResponse({ ...json, cacheControl: 'no-transform' })).toBe(false)
  })
})
