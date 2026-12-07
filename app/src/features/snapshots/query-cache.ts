import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * First non-null value `pick` returns over every cached query under `prefix` (search results,
 * stop boards). Shared by the route and stop snapshot finders (05 §17-4).
 */
export function findInQueries<T>(
  client: QueryClient,
  prefix: QueryKey,
  pick: (data: unknown, key: QueryKey) => T | null,
): T | null {
  for (const [key, data] of client.getQueriesData({ queryKey: prefix })) {
    if (data === undefined) continue;
    const hit = pick(data, key);
    if (hit !== null) return hit;
  }
  return null;
}
