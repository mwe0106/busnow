/** Minimal expo-router stand-in for screen tests: records navigation, renders header buttons. */
import type { ReactNode } from 'react';

export const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
export const useRouter = () => router;
export const useIsFocused = () => true;
export const useRootNavigationState = () => ({ key: 'root' });
export const useLocalSearchParams = () => ({});

function Screen({ options }: { options?: { headerRight?: () => ReactNode; title?: string } }) {
  return options?.headerRight ? <>{options.headerRight()}</> : null;
}

export const Stack = Object.assign(({ children }: { children?: ReactNode }) => <>{children}</>, { Screen });
export const Link = ({ children }: { children: ReactNode }) => children;
