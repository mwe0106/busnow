/** Timing and size constants (exported for tests — 06 F2). */
export const POLL_INTERVAL_MS = 15_000;
export const REQUEST_TIMEOUT_MS = 10_000;
/** Show "waking the server" after a first request has been pending this long (FR-19). */
export const WAKING_SHOW_AFTER_MS = 3_000;
/** Give up waiting for a cold server after this long and show an error (AC-07-5). */
export const WAKING_GIVE_UP_MS = 60_000;
/** Last success older than this → "last updated" text turns warning color (03 §6-3). */
export const STALE_AFTER_MS = 45_000;
export const SEARCH_DEBOUNCE_MS = 300;

export const MAX_RECENT = 10;
export const MAX_FAVORITES = 20;
export const MAX_FAVORITE_STOPS = 20;
export const MAX_RECENT_STOPS = 10;
export const MAX_LOCAL_ALERTS = 20;
export const MAX_ACTIVE_ALERTS = 5;
export const ALERT_MINUTE_CHOICES = [1, 3, 5, 10] as const;
export type AlertMinutes = (typeof ALERT_MINUTE_CHOICES)[number];
export const DEFAULT_ALERT_MINUTES: AlertMinutes = 3;
/** Triggered alerts are removed from the device list this long after triggering (02 §6). */
export const TRIGGERED_RETENTION_MS = 24 * 60 * 60 * 1000;

/** Retries: transient codes twice, TIMEOUT (cold server) up to ~60 s (05 §3-3). */
export const TRANSIENT_RETRY_LIMIT = 2;
export const TIMEOUT_RETRY_LIMIT = 5;

export const SNACKBAR_MS = 4_000;
export const SNACKBAR_SCREEN_READER_MS = 10_000;

export const STATIC_STALE_MS = 24 * 60 * 60 * 1000;
export const SEARCH_STALE_MS = 60 * 60 * 1000;
export const HEALTH_STALE_MS = 5 * 60 * 1000;

/** FL-03 server warm-up (05 §17-2): after this long in the background, ping /health on return. */
export const WARMUP_AFTER_BACKGROUND_MS = 10 * 60 * 1000;
/** Skip the warm-up when /health succeeded this recently (the instance is still up). */
export const WARMUP_RECENT_MS = 60 * 1000;
