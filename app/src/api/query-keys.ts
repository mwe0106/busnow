export const queryKeys = {
  health: () => ['health'] as const,
  routeSearch: (q: string) => ['routes', 'search', q] as const,
  routeDetail: (routeId: string) => ['routes', routeId, 'detail'] as const,
  routePath: (routeId: string) => ['routes', routeId, 'path'] as const,
  routeBuses: (routeId: string) => ['routes', routeId, 'buses'] as const,
  stopArrivals: (routeId: string, stopId: string, seq: number) =>
    ['routes', routeId, 'stops', stopId, seq, 'arrivals'] as const,
  stopSearch: (q: string) => ['stops', 'search', q] as const,
  stopBoard: (stopId: string) => ['stops', stopId, 'board'] as const,
  alerts: (deviceId: string) => ['alerts', deviceId] as const,
};
