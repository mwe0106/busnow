import { type RefObject, useEffect } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

/**
 * Moves screen-reader focus to `ref` when `token` changes to a positive value and `ready` is true
 * (03 §10-1: after a cross-tab button, focus goes to the new tab's result title). Best effort.
 */
export function useA11yFocus(ref: RefObject<HostInstance | null>, token: number, ready: boolean): void {
  useEffect(() => {
    if (token <= 0 || !ready || !ref.current) return;
    try {
      AccessibilityInfo.sendAccessibilityEvent?.(ref.current, 'focus');
    } catch {
      // not supported on this platform/runtime: focus stays where it is
    }
  }, [ref, token, ready]);
}
