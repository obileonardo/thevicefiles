// Byte ranges for the hero's trailer and sound (Chime, 4 Dec 2026: "the trailer is not playing, it's just stagnant").
// Workers static assets answer a Range request with the whole file (200, no Accept-Ranges). Safari, which every
// iPhone browser runs on, asks for a piece of a video first and plays it only from a server that answers with that
// piece (206). Chrome doesn't mind, so the trailer played there and sat on its poster in Safari.
// This Worker runs only for /media/hero/* (run_worker_first in wrangler.jsonc). Everything else is still served
// straight from the assets, and here it passes on whatever the assets send unless a single byte range was asked for.

/** @param {Request} request @param {{ ASSETS: { fetch(r: Request): Promise<Response> } }} env */
async function handle(request, env) {
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 200 || (request.method !== 'GET' && request.method !== 'HEAD') || res.headers.has('Content-Encoding')) return res;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  const range = request.headers.get('Range');
  const ifRange = request.headers.get('If-Range');
  const stale = ifRange && ifRange !== res.headers.get('ETag') && ifRange !== res.headers.get('Last-Modified');
  const m = range && !stale && request.method === 'GET' ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  // No range, a changed file, or a form we don't serve (several ranges): the whole file, as the spec allows.
  if (!m || (m[1] === '' && m[2] === '')) return new Response(res.body, { status: 200, headers });

  const body = await res.arrayBuffer();
  const size = body.byteLength;
  let start;
  let end;
  if (m[1] === '') {
    const n = Number(m[2]); // the last n bytes
    start = Math.max(0, size - n);
    end = n > 0 ? size - 1 : -1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

export default { fetch: handle };
