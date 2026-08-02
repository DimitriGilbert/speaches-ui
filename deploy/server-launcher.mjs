/**
 * Production node launcher for the TanStack Start build.
 *
 * The build (dist/server/server.js) exports a default fetch handler
 * (a (request: Request) => Response function) rather than a self-listening
 * server. This launcher mounts that handler on Node's http server.
 *
 * Env:
 *   PORT (default 3000) — port to listen on
 *   HOST (default 0.0.0.0) — bind address
 */
import { createServer } from 'node:http'
import { hostname } from 'node:os'

// Import the built server entry. Its default export is { fetch } (a Hono-style
// (request) => Response handler) produced by createServerEntry.
const serverEntry = await import('../dist/server/server.js')
const handler =
  typeof serverEntry.default === 'function'
    ? serverEntry.default
    : serverEntry.default?.fetch

if (typeof handler !== 'function') {
  console.error(
    'Build did not export a default fetch handler. Got:',
    typeof serverEntry.default,
    Object.keys(serverEntry.default ?? {}),
  )
  process.exit(1)
}

const PORT = Number(process.env.PORT ?? 3000)
const HOST = process.env.HOST ?? '0.0.0.0'

const server = createServer(async (req, res) => {
  // Build a web Request from the raw IncomingMessage.
  const protocol = req.socket.encrypted ? 'https' : 'http'
  const url = new URL(req.url ?? '/', `${protocol}://${req.headers.host ?? hostname()}`)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((vv) => headers.append(k, vv))
    else if (v != null) headers.set(k, v)
  }
  // Read the body (if any) into a Buffer.
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length ? Buffer.concat(chunks) : undefined

  let webRes
  try {
    webRes = await handler(
      new Request(url, {
        method: req.method,
        headers,
        body: body && body.length > 0 ? body : undefined,
        // @ts-expect-error Node's Request supports this for streaming bodies.
        duplex: 'half',
      }),
    )
  } catch (err) {
    console.error(err)
    res.statusCode = 500
    res.end('Internal Server Error')
    return
  }

  res.statusCode = webRes.status
  webRes.headers.forEach((v, k) => res.setHeader(k, v))
  if (webRes.body) {
    const reader = webRes.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      res.write(value)
    }
  }
  res.end()
})

server.listen(PORT, HOST, () => {
  console.log(`speaches-ui listening on http://${HOST}:${PORT}`)
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down`)
    server.close(() => process.exit(0))
  })
}
