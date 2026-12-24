/**
 * The counter's two addresses:
 *   POST /v1/sync  {"player": "<32 hex digits>", "ids": ["firstKill", …]}
 *   GET  /v1/stats
 * Both answer {"players": n, "counts": {"firstKill": n, …}}. Only the published
 * game's pages may read the answers (CORS), and anything malformed is refused
 * before it costs the storage a row.
 */
import type { Numbers } from './counter';

/** Where the game is played. */
export const GAME_ORIGIN = 'https://ek-1021.github.io';
/** A full list of achievements is under 1 KB. */
export const MAX_BODY = 4_096;
export const MAX_IDS = 200;
/** How long the totals are answered from memory. */
export const STATS_MS = 60_000;

export interface ApiDeps {
  sync(player: string, ids: string[]): Promise<Numbers | null>;
  stats(): Promise<Numbers>;
  /** False when this address asks too often. */
  allow(address: string): Promise<boolean>;
  now(): number;
}

const HEADERS = {
  'access-control-allow-origin': GAME_ORIGIN,
  vary: 'Origin',
  'x-content-type-options': 'nosniff',
};

const answer = (status: number, body: unknown, cache = 'no-store'): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'content-type': 'application/json', 'cache-control': cache } });
const refuse = (status: number, error: string): Response => answer(status, { error });

/** The body as text, or null when it is longer than allowed (read no further than that). */
async function shortBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** What the game sent; null when it is anything else. */
export function readSync(text: string): { player: string; ids: string[] } | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { player, ids } = raw as Record<string, unknown>;
  if (typeof player !== 'string' || !/^[0-9a-f]{32}$/.test(player)) return null;
  if (!Array.isArray(ids) || ids.length > MAX_IDS || !ids.every((id) => typeof id === 'string' && /^\w{1,32}$/.test(id))) return null;
  return { player, ids: ids as string[] };
}

/** Answers the requests of one running Worker. */
export function api(deps: ApiDeps): (request: Request) => Promise<Response> {
  let known: { numbers: Numbers; at: number } | null = null;
  const keep = (numbers: Numbers): Numbers => {
    known = { numbers, at: deps.now() };
    return numbers;
  };

  return async (request) => {
    const { pathname } = new URL(request.url);
    const stats = pathname === '/v1/stats';
    if (!stats && pathname !== '/v1/sync') return refuse(404, 'not found');
    if (request.method === 'OPTIONS') {
      const allowed = { 'access-control-allow-methods': stats ? 'GET' : 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
      return new Response(null, { status: 204, headers: { ...HEADERS, ...allowed } });
    }
    if (request.method !== (stats ? 'GET' : 'POST')) return refuse(405, 'method not allowed');
    try {
      if (stats) {
        const fresh = known !== null && deps.now() - known.at < STATS_MS;
        return answer(200, fresh ? known!.numbers : keep(await deps.stats()), 'public, max-age=300');
      }
      if (request.headers.get('origin') !== GAME_ORIGIN) return refuse(403, 'only the game');
      if (!(await deps.allow(request.headers.get('cf-connecting-ip') ?? ''))) return refuse(429, 'too often');
      const body = await shortBody(request);
      if (body === null) return refuse(413, 'too long');
      const message = readSync(body);
      if (!message) return refuse(400, 'not understood');
      const numbers = await deps.sync(message.player, message.ids);
      return numbers ? answer(200, keep(numbers)) : refuse(429, 'too many new players today');
    } catch {
      // The day's free allowance is used up, or the storage is not there: the game asks again later.
      return refuse(503, 'try again later');
    }
  };
}
