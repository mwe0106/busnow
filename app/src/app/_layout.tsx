import '@/i18n';

import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { makeQueryClient } from '@/api/query-client';
import { SnackbarProvider } from '@/components/snackbar';
import { useAppBootstrap } from '@/features/app/use-app-bootstrap';
import { useServerWarmup } from '@/features/app/use-server-warmup';
import { useNotificationRouting } from '@/features/alerts/use-notification-routing';

/**
 * Back from a deep-linked screen goes to the home screen (01 §4-2). `anchor` replaces the deprecated
 * `initialRouteName` (Expo Router SDK 58 "Router settings").
 */
export const unstable_settings = { anchor: 'index' };

function AppEffects() {
  useAppBootstrap();
  // FL-03: wake the server at start / after a long background, whatever screen is shown (05 §17-2).
  useServerWarmup();
  useNotificationRouting();
  return null;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const { t } = useTranslation();
  const [queryClient] = useState(makeQueryClient);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
          <SnackbarProvider>
            <StatusBar style="auto" />
            <AppEffects />
            <Stack>
              <Stack.Screen name="index" options={{ title: t('search.title') }} />
              <Stack.Screen name="routes/[routeId]/index" options={{ title: t('route.title') }} />
              <Stack.Screen name="routes/[routeId]/stops/[stopId]" options={{ title: t('route.title') }} />
              <Stack.Screen name="stops/[stopId]" options={{ title: t('board.title') }} />
              <Stack.Screen name="settings/index" options={{ title: t('settings.title') }} />
              <Stack.Screen name="settings/language" options={{ title: t('language.title') }} />
              <Stack.Screen name="settings/about" options={{ title: t('about.title') }} />
            </Stack>
          </SnackbarProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
