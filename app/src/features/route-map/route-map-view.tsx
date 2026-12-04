/**
 * Route map seam (01 D1, 03 §5). V1 renders a key-free SVG diagram; V2 swaps in a real map
 * (react-native-maps) that implements the same props, without touching the screen.
 */
import type { Bus, LatLng, Stop } from '@/api/types';

import { SvgRouteMap } from './svg-route-map';

export type RouteMapViewProps = {
  path: LatLng[];
  stops: Stop[];
  buses: Bus[];
  routeName: string;
  selectedStopSeq: number | null;
  /** Data could not be refreshed: hollow "outdated" markers (03 §6-4). */
  stale: boolean;
  onPressBus: (bus: Bus) => void;
  onPressStop: (stop: Stop) => void;
  /** Accessibility alternative: switch to the list view (03 §5-6). */
  onShowList: () => void;
};

export function RouteMapView(props: RouteMapViewProps) {
  return <SvgRouteMap {...props} />;
}
