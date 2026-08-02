/**
 * Production node launcher for the TanStack Start build.
 *
 * The build (dist/server/server.js) exports a default { fetch } handler
 * (a Hono-style (request) => Response) rather than a self-listening server.
 * It also does NOT serve the static client assets under dist/client — that's
 * on us. This launcher:
 *   1. serves static files from dist/client (css/js/images) with correct
 *      content-types and immutable caching,
 *   2. delegates everything else to the app's fetch handler (SSR + API).
 *
 * Env:
 *   PORT (default 3000) — port to listen on
 *   HOST (default 0.0.0.0) — bind address
 */
import { createServer } from 'node:http'
import { hostname } from 'node:os'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = join(fileURLToPath(import.meta.url), '..')
const CLIENT_DIR = join(__dirname, '..', 'dist', 'client')

// Import the built server entry. Its default export is { fetch } (a Hono-style
// (request) => Response handler) produced by createServerEntry.
const serverEntry = await import('../dist/server/server.js')
const appHandler =
  typeof serverEntry.default === 'function'
    ? serverEntry.default
    : serverEntry.default?.fetch

if (typeof appHandler !== 'function') {
  console.error(
    'Build did not export a default fetch handler. Got:',
    typeof serverEntry.default,
    Object.keys(serverEntry.default ?? {}),
  )
  process.exit(1)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

/** Try to serve a static file from dist/client. Returns Response or null. */
async function tryStatic(req) {
  // Only consider GET/HEAD for static assets.
  if (req.method !== 'GET' && req.method !== 'HEAD') return null

  const url = new URL(req.url)
  let pathname = url.pathname
  // Map "/" → index.html (SPA fallback for any deep link without a route).
  if (pathname === '/') pathname = '/index.html'

  // Guard against path traversal.
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  if (safe.includes('..')) return null

  const filePath = join(CLIENT_DIR, safe)
  // Must resolve inside CLIENT_DIR.
  if (!filePath.startsWith(CLIENT_DIR)) return null

  let s
  try {
    s = await stat(filePath)
  } catch {
    return null
  }
  if (!s.isFile()) return null

  const ext = extname(filePath).toLowerCase()
  const headers = {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    // Hashed filenames under /assets/ are immutable; everything else revalidate.
    cache_control: pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
  }

  if (req.method === 'HEAD') {
    return new Response(null, { status: 200, headers })
  }
  const body = await readFile(filePath)
  return new Response(body, { headers })
}

/** Convert a Node IncomingMessage to a Web Request. */
async function toWebRequest(req) {
  const protocol = req.socket.encrypted ? 'https' : 'http'
  const url = new URL(
    req.url ?? '/',
    `${protocol}://${req.headers.host ?? hostname()}`,
  )
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((vv) => headers.append(k, vv))
    else if (v != null) headers.set(k, v)
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  return new Request(url, {
    method: req.method,
    headers,
    body: body && body.length > 0 ? body : undefined,
    // @ts-expect-error Node's Request supports duplex for streaming bodies.
    duplex: 'half',
  })
}

/** Stream a Web Response body into the Node ServerResponse. */
async function writeResponse(webRes, res) {
  res.statusCode = webRes.status
  webRes.headers.forEach((v, k) => res.setHeader(k, v))
  if (!webRes.body) {
    res.end()
    return
  }
  const reader = webRes.body.getReader()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    res.write(value)
  }
  res.end()
}

const server = createServer(async (req, res) => {
  try {
    // 1. Static files from dist/client (css/js/images).
    const webReq = await toWebRequest(req)
    const staticRes = await tryStatic(webReq)
    if (staticRes) {
      await writeResponse(staticRes, res)
      return
    }
    // 2. Everything else → app handler (SSR pages + /api/* routes).
    const appRes = await appHandler(webReq)
    await writeResponse(appRes, res)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.statusCode = 500
    res.end('Internal Server Error')
  }
})

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? '0.0.0.0'
server.listen(PORT, HOST, () => {
  console.log(`speaches-ui listening on http://${HOST}:${PORT}`)
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down`)
    server.close(() => process.exit(0))
  })
}
