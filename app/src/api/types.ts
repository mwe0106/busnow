/**
 * Friendly names for the generated contract types. Regenerate schema.d.ts with `npm run gen:api`
 * after the server contract (../contract/openapi.json) changes; never edit schema.d.ts by hand.
 */
import type { components } from './schema';

type Schemas = components['schemas'];

export type RouteSummary = Schemas['RouteSummary'];
export type RouteType = Schemas['RouteType'];
export type RouteDetail = Schemas['RouteDetail'];
export type RoutePath = Schemas['RoutePath'];
export type RouteBuses = Schemas['RouteBuses'];
export type StopArrivals = Schemas['StopArrivals'];
export type ErrorBody = Schemas['ErrorBody'];
