import { askScout } from '../server/aiScout'
import { getMatches } from '../server/matches'
import { geocodePlace, weatherAt } from '../server/places'
import { runScoutTool, type ScoutContext } from '../server/scoutTools'
import { buildSitemapXml, injectSeoHtml } from '../server/seo'

export interface Env {
  ASSETS: Fetcher
  AI?: {
    run: (
      model: string,
      input: Record<string, unknown>,
    ) => Promise<{ response?: string; result?: string } | string>
  }
  GOOGLE_SITE_VERIFICATION?: string
  /** Cloudflare Web Analytics site token (beacon). */
  CF_WEB_ANALYTICS_TOKEN?: string
  SCOUT_ASK_LIMITER?: RateLimit
  SCOUT_ALONG_LIMITER?: RateLimit
}

type RateLimit = { limit(opts: { key: string }): Promise<{ success: boolean }> }

/** Cloudflare rate-limit binding (shared across isolates); in-memory fallback in dev. */
async function allowed(limiter: RateLimit | undefined, ip: string, fallback: () => boolean) {
  if (!limiter) return fallback()
  try {
    return (await limiter.limit({ key: ip })).success
  } catch {
    return fallback()
  }
}

const askHits = new Map<string, { count: number; resetAt: number }>()

function rateLimitAsk(ip: string, limit = 20, windowMs = 60 * 60 * 1000) {
  const now = Date.now()
  const cur = askHits.get(ip)
  if (!cur || now > cur.resetAt) {
    askHits.set(ip, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (cur.count >= limit) return false
  cur.count++
  return true
}

function clientIp(request: Request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}

function parseScoutContext(body: Record<string, unknown>): ScoutContext {
  const ctx = (body.context && typeof body.context === 'object'
    ? body.context
    : {}) as Record<string, unknown>
  return {
    from: typeof ctx.from === 'string' ? ctx.from : undefined,
    to: typeof ctx.to === 'string' ? ctx.to : undefined,
    baseQuery: typeof ctx.baseQuery === 'string' ? ctx.baseQuery : undefined,
    baseLat: typeof ctx.baseLat === 'number' ? ctx.baseLat : undefined,
    baseLon: typeof ctx.baseLon === 'number' ? ctx.baseLon : undefined,
    gender:
      ctx.gender === 'Man' || ctx.gender === 'Kvinna' || ctx.gender === 'all'
        ? ctx.gender
        : undefined,
    ageCategory: typeof ctx.ageCategory === 'string' ? ctx.ageCategory : undefined,
    query: typeof ctx.query === 'string' ? ctx.query : undefined,
  }
}

function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(data), { ...init, headers })
}

function injectWebAnalytics(html: string, env: Env): string {
  const token = env.CF_WEB_ANALYTICS_TOKEN?.trim()
  if (!token || html.includes('cloudflareinsights.com/beacon')) return html
  const beacon = JSON.stringify({ token, spa: true })
  const snippet = `<!-- Cloudflare Web Analytics --><script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${beacon}'></script><!-- End Cloudflare Web Analytics -->`
  if (html.includes('</body>')) return html.replace('</body>', () => `${snippet}\n</body>`)
  return `${html}\n${snippet}`
}

async function htmlResponse(html: string, env: Env, init?: ResponseInit) {
  const headers = new Headers(init?.headers)
  headers.set('Content-Type', 'text/html; charset=utf-8')
  headers.delete('content-length')
  return new Response(injectWebAnalytics(html, env), { ...init, headers })
}

async function seoPage(request: Request, env: Env, pathname: string) {
  const assetRes = await env.ASSETS.fetch(new URL('/index.html', request.url))
  let html = await assetRes.text()
  html = await injectSeoHtml(html, pathname)
  if (env.GOOGLE_SITE_VERIFICATION?.trim()) {
    const token = env.GOOGLE_SITE_VERIFICATION.trim()
    html = html.replace(
      '</head>',
      () => `<meta name="google-site-verification" content="${token}" />\n  </head>`,
    )
  }
  return htmlResponse(html, env, {
    headers: { 'Cache-Control': 'public, max-age=120' },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/sitemap.xml') {
      try {
        const xml = await buildSitemapXml()
        return new Response(xml, {
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
          },
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sitemap error'
        return new Response(message, { status: 502 })
      }
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true })
    }

    if (url.pathname === '/api/matches' || url.pathname === '/api/matches/') {
      try {
        const from = url.searchParams.get('from') ?? undefined
        const to = url.searchParams.get('to') ?? undefined
        const payload = await getMatches(from, to)
        return json(payload, {
          headers: { 'Cache-Control': 'public, max-age=60' },
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Okänt fel'
        const status =
          err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : 502
        return json({ error: message }, { status })
      }
    }

    if (url.pathname === '/api/geocode' || url.pathname === '/api/geocode/') {
      try {
        const q = url.searchParams.get('q') ?? ''
        const point = await geocodePlace(q)
        return json(
          { point },
          { headers: { 'Cache-Control': `public, max-age=${point ? 86400 : 600}` } },
        )
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Okänt fel'
        const status =
          err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : 502
        return json({ error: message }, { status })
      }
    }

    if (url.pathname === '/api/weather' || url.pathname === '/api/weather/') {
      try {
        const lat = Number(url.searchParams.get('lat'))
        const lon = Number(url.searchParams.get('lon'))
        const at = url.searchParams.get('at') ?? ''
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !at) {
          return json({ error: 'lat, lon och at krävs' }, { status: 400 })
        }
        const weather = await weatherAt(lat, lon, at)
        return json(weather, {
          headers: { 'Cache-Control': 'public, max-age=1800' },
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Okänt fel'
        const status =
          err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
            ? err.status
            : 502
        return json({ error: message }, { status })
      }
    }

    if (
      (url.pathname === '/api/scout/ask' || url.pathname === '/api/scout/ask/') &&
      request.method === 'POST'
    ) {
      try {
        if (!(await allowed(env.SCOUT_ASK_LIMITER, clientIp(request), () => rateLimitAsk(clientIp(request))))) {
          return json({ error: 'För många frågor – försök igen senare.' }, { status: 429 })
        }
        const body = (await request.json()) as Record<string, unknown>
        const message = typeof body.message === 'string' ? body.message : ''
        const ctx = parseScoutContext(body)
        const result = await askScout(message, ctx, env.AI ?? null)
        return json(result)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Okänt fel'
        return json({ error: message }, { status: 502 })
      }
    }

    if (
      (url.pathname === '/api/scout/along' || url.pathname === '/api/scout/along/') &&
      request.method === 'POST'
    ) {
      try {
        if (!(await allowed(env.SCOUT_ALONG_LIMITER, clientIp(request), () => rateLimitAsk(`along:${clientIp(request)}`, 60)))) {
          return json({ error: 'För många sökningar – försök igen om en minut.' }, { status: 429 })
        }
        const body = (await request.json()) as Record<string, unknown>
        const ctx = parseScoutContext(body)
        const result = await runScoutTool(
          'matches_along_route',
          {
            fromPlace: body.fromPlace,
            toPlace: body.toPlace,
            departTime: body.departTime,
            day: body.day,
            corridorKm: body.corridorKm,
            watchMinutes: body.watchMinutes,
          },
          ctx,
        )
        return json(result)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Okänt fel'
        return json({ error: message }, { status: 502 })
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return json({ error: 'Not found' }, { status: 404 })
    }

    if (
      url.pathname === '/.well-known/security.txt' ||
      url.pathname === '/security.txt'
    ) {
      const asset = await env.ASSETS.fetch(
        new URL('/.well-known/security.txt', request.url),
      )
      if (!asset.ok) {
        return new Response('Not found', { status: 404 })
      }
      return new Response(await asset.text(), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      })
    }

    const path = url.pathname.replace(/\/+$/, '') || '/'
    if (
      path === '/idag' ||
      path === '/imorgon' ||
      path.startsWith('/lag/') ||
      path.startsWith('/distrikt/') ||
      path.startsWith('/matcher/')
    ) {
      try {
        return await seoPage(request, env, path)
      } catch {
        // fall through to SPA
      }
    }

    const assetRes = await env.ASSETS.fetch(request)
    const contentType = assetRes.headers.get('content-type') || ''
    if (!contentType.includes('text/html')) return assetRes

    let html = await assetRes.text()
    if (env.GOOGLE_SITE_VERIFICATION?.trim() && !html.includes('google-site-verification')) {
      const token = env.GOOGLE_SITE_VERIFICATION.trim()
      html = html.replace(
        '</head>',
        () => `<meta name="google-site-verification" content="${token}" />\n  </head>`,
      )
    }
    return htmlResponse(html, env, {
      status: assetRes.status,
      headers: assetRes.headers,
    })
  },
}
