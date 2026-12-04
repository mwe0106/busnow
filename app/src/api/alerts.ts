import { apiDelete, apiGet, apiPost } from './client';
import type { Alert, AlertCreate, AlertList } from './types';

export function createAlert(body: AlertCreate): Promise<Alert> {
  return apiPost<Alert>('/alerts', body);
}

export function listAlerts(deviceId: string, signal?: AbortSignal): Promise<AlertList> {
  return apiGet<AlertList>('/alerts', { device_id: deviceId }, signal);
}

export function getAlert(alertId: string, deviceId: string, signal?: AbortSignal): Promise<Alert> {
  return apiGet<Alert>(`/alerts/${encodeURIComponent(alertId)}`, { device_id: deviceId }, signal);
}

export function deleteAlert(alertId: string, deviceId: string): Promise<void> {
  return apiDelete(`/alerts/${encodeURIComponent(alertId)}`, { device_id: deviceId });
}
