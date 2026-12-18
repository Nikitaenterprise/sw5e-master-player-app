// Text goes to the phones compressed (F-197).
//
// A phone's first page is mostly text — the application's code, its styles, the sheets —
// and text shrinks three to four times. The table's wifi is one small router for six
// screens that all open at once at the start of the evening. Only `node:zlib`, which Node
// brings itself: no package (ADR 0004).
//
// gzip and not Brotli: a browser offers Brotli over https only, and the phones come to a
// plain http address on the local network.
//
// The live socket is NOT compressed, on purpose. Safari has dropped connections with
// compressed messages: on iOS 15 with large ones (WebKit 228296, fixed in 15.4), and a
// rarer case is still open in Safari 26 (WebKit 326651, seen 19.12.2026). Neither is known
// to happen with `ws`, but nobody has tried it on the party's iPhones either, and a phone
// that falls out of the fight costs more than the half megabyte it would save.
import { gzip } from 'node:zlib';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** Below this a compressed answer is hardly smaller than the plain one. */
export const WORTH_COMPRESSING = 1024;

/** What shrinks. Pictures and woff2 fonts are compressed inside already. */
const TEXT = /^(text\/|application\/json|image\/svg\+xml|font\/ttf)/;

/** Whether this browser takes gzip: named in its header and not refused with `q=0`. */
export function takesGzip(header: string | string[] | undefined): boolean {
  return String(header ?? '').split(',').some((one) => {
    const [name, ...parameters] = one.trim().toLowerCase().split(';');
    return name === 'gzip' && !parameters.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p));
  });
}

/**
 * Answers with a body: compressed when the browser takes it and it is worth it, as it is
 * otherwise — also when compressing fails, because a large answer beats none.
 */
export function respond(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  headers: Record<string, string>,
  body: string | Buffer,
): void {
  const plain = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const shrinks = TEXT.test(headers['content-type'] ?? '') && plain.length >= WORTH_COMPRESSING;
  // Whoever keeps copies must know that the answer depends on this header.
  const all = shrinks ? { ...headers, vary: 'accept-encoding' } : headers;
  const asIs = (): void => { response.writeHead(status, { ...all, 'content-length': plain.length }).end(plain); };
  if (!shrinks || !takesGzip(request.headers['accept-encoding'])) {
    asIs();
    return;
  }
  gzip(plain, (error, small) => {
    if (response.destroyed || response.headersSent) return;
    if (error !== null) asIs();
    else response.writeHead(status, { ...all, 'content-encoding': 'gzip', 'content-length': small.length }).end(small);
  });
}
