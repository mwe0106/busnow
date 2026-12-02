import '@/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'react-native';

import { ApiError } from '@/api/client';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Retry transient failures only; NOT_FOUND or a spent quota will not fix themselves.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          error instanceof ApiError &&
          ['NETWORK', 'TIMEOUT', 'UPSTREAM_UNAVAILABLE'].includes(error.code),
      },
    },
  });
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const { t } = useTranslation();
  const [queryClient] = useState(makeQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <StatusBar style="auto" />
        <Stack>
          <Stack.Screen name="index" options={{ title: t('search.title') }} />
          <Stack.Screen name="routes/[routeId]" options={{ title: t('route.title') }} />
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
