/**
 * The app's only source of "now" (06 F1). Tests replace it with jest.spyOn(clock, 'now').
 * Never call Date.now() directly in screens or hooks.
 */
export const clock = {
  now(): number {
    return Date.now();
  },
};

export function now(): number {
  return clock.now();
}

export function nowIso(): string {
  return new Date(clock.now()).toISOString();
}
