import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/i18n';
import { RouteMapView } from '@/features/route-map/route-map-view';
import { layoutLabels } from '@/features/route-map/svg-route-map';
import { buses472, detail472, path472 } from '@/test-utils/fixtures';

const mockPolylineRenders = jest.fn();

jest.mock('react-native-svg', () => {
  const actual = jest.requireActual('react-native-svg');
  const { createElement } = jest.requireActual('react');
  const Polyline = (props: object) => {
    mockPolylineRenders();
    return createElement(actual.Polyline, props);
  };
  return { __esModule: true, ...actual, default: actual.default, Polyline };
});

const noop = () => undefined;

function mapProps(buses = buses472().buses, stale = false) {
  return {
    path: path472.points,
    stops: detail472.stops,
    buses,
    routeName: '472',
    selectedStopSeq: 10,
    stale,
    onPressBus: jest.fn(),
    onPressStop: jest.fn(),
    onShowList: noop,
  };
}

describe('RouteMapView (SVG) [AC-02-5]', () => {
  it('draws path, turning diamond, selected ring and 48 dp bus markers; buses update without redrawing the route', async () => {
    const props = mapProps();
    await render(<RouteMapView {...props} />);
    await fireEvent(screen.getByTestId('route-map'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 480 } },
    });
    expect(screen.getByTestId('map-static-layer', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('map-turning', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('map-selected', { includeHiddenElements: true })).toBeTruthy();
    const marker = screen.getByTestId('bus-marker-901100024');
    expect(marker.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ width: 48, height: 48 })]));
    const rendersBefore = mockPolylineRenders.mock.calls.length;
    expect(rendersBefore).toBeGreaterThan(0);

    // 15 s later: buses moved (new array, same route data)
    await screen.rerender(<RouteMapView {...props} buses={buses472(undefined, 1).buses} />);
    expect(mockPolylineRenders.mock.calls.length).toBe(rendersBefore);
    expect(screen.getByTestId('bus-marker-901100024')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('bus-marker-901100024'));
    expect(props.onPressBus).toHaveBeenCalledWith(expect.objectContaining({ vehicle_id: '901100024' }));
  });

  it('outdated data → hollow markers (shape, not opacity) [USA-23]', async () => {
    await render(<RouteMapView {...mapProps(undefined, true)} />);
    await fireEvent(screen.getByTestId('route-map'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 480 } },
    });
    expect(screen.getAllByTestId('bus-dot-stale', { includeHiddenElements: true }).length).toBe(3);
  });

  it('hides lower-priority labels that overlap', () => {
    const kept = layoutLabels([
      { key: 'a', text: '기점 A', point: { x: 10, y: 10 }, priority: 2 },
      { key: 'b', text: '회차 B', point: { x: 12, y: 12 }, priority: 3 },
      { key: 'c', text: '종점 C', point: { x: 200, y: 200 }, priority: 1 },
    ]);
    expect(kept.map((l) => l.key).sort()).toEqual(['b', 'c']);
  });
});
