import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SNACKBAR_MS, SNACKBAR_SCREEN_READER_MS } from '@/constants/config';
import { Elevation, Radius, Spacing, usePalette } from '@/constants/theme';
import { useScreenReaderEnabled } from '@/lib/use-screen-reader';

import { AppText } from './text';

type SnackbarApi = { show(message: string): void };

const SnackbarContext = createContext<SnackbarApi>({ show: () => undefined });

export function useSnackbar(): SnackbarApi {
  return useContext(SnackbarContext);
}

/** One snackbar at a time; 4 s, or 10 s with a screen reader; announced once (03 §3-8). */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null);
  const screenReader = useScreenReaderEnabled();
  const counter = useRef(0);

  const show = useCallback((text: string) => {
    counter.current += 1;
    setMessage({ text, key: counter.current });
    AccessibilityInfo.announceForAccessibility(text);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), screenReader ? SNACKBAR_SCREEN_READER_MS : SNACKBAR_MS);
    return () => clearTimeout(timer);
  }, [message, screenReader]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <SnackbarContext.Provider value={api}>
      {children}
      {message ? <SnackbarView text={message.text} /> : null}
    </SnackbarContext.Provider>
  );
}

function SnackbarView({ text }: { text: string }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      testID="snackbar"
      style={[
        styles.snackbar,
        { backgroundColor: palette.inverseSurface, bottom: insets.bottom + Spacing.lg },
        Elevation,
      ]}>
      <AppText variant="bodyMedium" style={{ color: palette.inverseText }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  snackbar: {
    position: 'absolute',
    start: Spacing.lg,
    end: Spacing.lg,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
  },
});
