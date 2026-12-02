import '@/i18n';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { makeQueryClient } from '@/api/query-client';
import { SnackbarProvider } from '@/components/snackbar';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

const clients: QueryClient[] = [];

/** No retries unless the test asks for the app's real policy. Cleared after each test (no open timers). */
export function testQueryClient(realRetry = false): QueryClient {
  const client = realRetry
    ? makeQueryClient()
    : new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  return client;
}

afterEach(() => {
  while (clients.length) clients.pop()?.clear();
});

export async function renderWithProviders(ui: ReactElement, client: QueryClient = testQueryClient()) {
  const result = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={client}>
        <SnackbarProvider>{ui}</SnackbarProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  return { ...result, client };
}
