// Cloudflare Pages Function: todo lo que llega a /api/* se reenvía a la API en Railway.
// Así el front y la API comparten origen (cookie httpOnly, sin CORS) y la API solo acepta lo
// que trae el secreto compartido. Variables de la función (Pages → Settings → Variables):
//   API_ORIGIN    https://tu-api.up.railway.app
//   PROXY_SECRET  el mismo valor que en Railway (texto aleatorio de 32+ caracteres; tipo Secret)

export type EnvProxy = { API_ORIGIN?: string; PROXY_SECRET?: string }
type Contexto = { request: Request; env: EnvProxy }

const json = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ error: { kind: 'db', code, message } }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

export async function reenviar({ request, env }: Contexto, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (!env.API_ORIGIN || !env.PROXY_SECRET) return json(503, 'UNAVAILABLE', 'Falta configurar API_ORIGIN o PROXY_SECRET en Cloudflare Pages')
  const entrada = new URL(request.url)
  const destino = new URL(`${entrada.pathname}${entrada.search}`, env.API_ORIGIN)
  const headers = new Headers(request.headers)
  // Lo que diga el navegador sobre estos encabezados no cuenta: los pone la función.
  headers.set('x-proxy-secret', env.PROXY_SECRET)
  headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') ?? '')
  headers.set('x-forwarded-host', entrada.host)
  headers.set('x-forwarded-proto', entrada.protocol.replace(':', ''))
  headers.delete('host')
  const conCuerpo = !['GET', 'HEAD'].includes(request.method)
  try {
    // La respuesta (incluido el flujo SSE de /api/tiempo-real y las cookies) pasa tal cual.
    return await fetchFn(destino, {
      method: request.method,
      headers,
      body: conCuerpo ? request.body : undefined,
      redirect: 'manual',
      ...(conCuerpo ? { duplex: 'half' } : {}),
    } as RequestInit)
  } catch {
    return json(502, 'UNAVAILABLE', 'La API no responde')
  }
}

export const onRequest = (ctx: Contexto) => reenviar(ctx)
