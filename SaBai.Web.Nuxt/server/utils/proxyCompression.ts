import type { ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { constants, createBrotliCompress, createGzip } from "node:zlib";

/**
 * Compression of API responses as they pass through the `/api` proxy.
 *
 * SaBai.API answers in plain JSON, and a few thousand patients are megabytes
 * of it: several seconds on the clinic's connection every time a list is
 * refreshed. JSON shrinks to about a tenth, so the proxy compresses what it
 * forwards with whichever of Brotli and gzip the browser accepts.
 *
 * Not compressed: photos, PDFs and other binary files (already compressed);
 * the broadcast stream (`text/event-stream`: its events must reach the browser
 * as they are written); bodies known to be under 1 KB; and empty responses.
 */

export type ProxyEncoding = "br" | "gzip";

const MIN_BYTES = 1024;
const COMPRESSIBLE = /^(?:application\/(?:[\w.-]+\+)?(?:json|xml)|application\/javascript|image\/svg\+xml|text\/(?!event-stream)[\w.+-]+)\s*(?:;|$)/i;

/** The best encoding the browser's `Accept-Encoding` allows (Brotli first), if any. */
export function pickProxyEncoding(acceptEncoding: string | undefined): ProxyEncoding | undefined {
  if (!acceptEncoding) return undefined;
  const accepted = new Set<string>();
  for (const part of acceptEncoding.split(",")) {
    const [name = "", ...params] = part.trim().toLowerCase().split(";");
    const q = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
    if (q && Number(q.slice(2)) === 0) continue;
    accepted.add(name.trim());
  }
  if (accepted.has("br")) return "br";
  if (accepted.has("gzip")) return "gzip";
  return undefined;
}

/** Whether a response with these properties is worth compressing. */
export function shouldCompressProxyResponse(response: {
  method: string;
  status: number;
  contentType: string | null;
  contentLength: string | null;
  cacheControl: string | null;
}): boolean {
  if (response.method === "HEAD" || response.status === 204 || response.status === 304) return false;
  if (!response.contentType || !COMPRESSIBLE.test(response.contentType)) return false;
  // A proxy must leave a `no-transform` response as it is.
  if (response.cacheControl && /\bno-transform\b/i.test(response.cacheControl)) return false;
  if (response.contentLength !== null && Number(response.contentLength) < MIN_BYTES) return false;
  return true;
}

/**
 * Sends `body` compressed and ends the response. The other headers must be
 * set already. Resolves when everything is sent; if the browser goes away
 * first, reading `body` stops (which ends the request to the API).
 */
export async function sendCompressed(res: ServerResponse, body: ReadableStream<Uint8Array>, encoding: ProxyEncoding): Promise<void> {
  res.setHeader("Content-Encoding", encoding);
  res.removeHeader("Content-Length");
  const vary = String(res.getHeader("Vary") ?? "");
  if (!/\baccept-encoding\b/i.test(vary)) res.setHeader("Vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
  const compress =
    encoding === "br"
      ? // Quality 4 of 11: close to gzip's speed, still smaller output.
        createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 4 } })
      : createGzip();
  try {
    await pipeline(Readable.fromWeb(body as unknown as NodeWebReadableStream<Uint8Array>), compress, res);
  } catch (error) {
    // The browser closed the connection (navigated away, cancelled the query).
    if ((error as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
  }
}
