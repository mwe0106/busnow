import { useQuery } from '@tanstack/react-query';

import { apiGet } from './client';
import type { RouteSummary } from './types';

export const queryKeys = {
  routeSearch: (q: string) => ['routes', 'search', q] as const,
};

/** Route number search. Static data: cached for a day on the server, an hour here. */
export function useRouteSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: queryKeys.routeSearch(q),
    queryFn: ({ signal }) => apiGet<RouteSummary[]>('/routes', { q }, signal),
    enabled: q.length > 0,
    staleTime: 60 * 60 * 1000,
  });
}
