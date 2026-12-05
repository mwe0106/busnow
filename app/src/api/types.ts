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
export type Arrival = Schemas['Arrival'];
export type Bus = Schemas['Bus'];
export type Stop = Schemas['Stop'];
export type LatLng = Schemas['LatLng'];
export type Congestion = Schemas['Congestion'];
export type ServiceStatus = Schemas['ServiceStatus'];
export type Health = Schemas['Health'];
export type Alert = Schemas['Alert'];
export type AlertCreate = Schemas['AlertCreate'];
export type AlertList = Schemas['AlertList'];
export type AlertStatus = Schemas['AlertStatus'];
export type ErrorBody = Schemas['ErrorBody'];
export type StopSummary = Schemas['StopSummary'];
export type StopRouteRef = Schemas['StopRouteRef'];
export type StopBoard = Schemas['StopBoard'];
export type StopBoardRow = Schemas['StopBoardRow'];
export type StopBoardRowStatus = Schemas['StopBoardRowStatus'];

const ROUTE_TYPES: readonly RouteType[] = [
  'airport', 'village', 'trunk', 'branch', 'circular', 'express', 'night', 'incheon', 'gyeonggi', 'other',
];
const CONGESTIONS: readonly Congestion[] = ['unknown', 'relaxed', 'normal', 'crowded', 'very_crowded'];
const SERVICE_STATUSES: readonly ServiceStatus[] = ['running', 'ended', 'unknown'];

/** Unknown enum values from a newer server fall back to a safe value (02 §8-2). */
export function safeRouteType(value: unknown): RouteType {
  return ROUTE_TYPES.includes(value as RouteType) ? (value as RouteType) : 'other';
}
export function safeCongestion(value: unknown): Congestion {
  return CONGESTIONS.includes(value as Congestion) ? (value as Congestion) : 'unknown';
}
export function safeServiceStatus(value: unknown): ServiceStatus {
  return SERVICE_STATUSES.includes(value as ServiceStatus) ? (value as ServiceStatus) : 'unknown';
}

/** Unknown row status from a newer server is treated as an error row (02 §10-2). */
export function safeRowStatus(value: unknown): StopBoardRowStatus {
  return value === 'ok' ? 'ok' : 'error';
}

/** Data modes that serve fake or recorded data → "demo data" badge (D5). */
export function isDemoMode(mode: string | null | undefined): boolean {
  return mode === 'dummy' || mode === 'replay';
}
