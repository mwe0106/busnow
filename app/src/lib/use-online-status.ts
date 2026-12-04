import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/**
 * NetInfo wrapper (06 F3). Returns false only when the device is known to be offline; unknown
 * (null, e.g. at startup) counts as online so the first request is not blocked.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => setOnline(state.isConnected !== false));
    return unsubscribe;
  }, []);
  return online;
}
