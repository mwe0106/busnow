import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AccessibilityActionEvent, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Polygon, Polyline, Text as SvgText } from 'react-native-svg';

import type { Bus, LatLng, Stop } from '@/api/types';
import { AppText } from '@/components/text';
import { type Palette, Radius, Spacing, TOUCH_TARGET, Typography, usePalette } from '@/constants/theme';
import { busA11yLabel } from '@/features/route-detail/bus-a11y';
import { BusDot } from '@/features/route-detail/bus-line';

import {
  busLatLng,
  canDrawMap,
  computeBounds,
  makeProjector,
  nearestStop,
  type Point,
  type Projector,
  type Size,
} from './projection';
import type { RouteMapViewProps } from './route-map-view';

type Label = { key: string; text: string; point: Point; priority: number };

const LABEL_CHAR_W = 7;
const LABEL_H = 16;

/** Drops lower-priority labels whose boxes overlap a kept one (03 §5-2). */
export function layoutLabels(labels: Label[]): Label[] {
  const kept: Label[] = [];
  const box = (l: Label) => ({ x1: l.point.x + 8, y1: l.point.y - LABEL_H, x2: l.point.x + 8 + l.text.length * LABEL_CHAR_W, y2: l.point.y + 4 });
  for (const label of [...labels].sort((a, b) => b.priority - a.priority)) {
    const b = box(label);
    const overlaps = kept.some((k) => {
      const o = box(k);
      return b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1;
    });
    if (!overlaps) kept.push(label);
  }
  return kept;
}

type StaticProps = {
  path: LatLng[];
  stops: Stop[];
  project: Projector;
  palette: Palette;
  selectedStopSeq: number | null;
  labels: Label[];
};

/**
 * Path, stops and labels. Depends only on route data, size and selection — never on buses, so the
 * 15 s refresh does not redraw it (03 §5-5, USA-34).
 */
export const StaticLayer = memo(function StaticLayer({ path, stops, project, palette, selectedStopSeq, labels }: StaticProps) {
  const pts = path.map(project);
  const first = stops[0];
  const last = stops[stops.length - 1];
  return (
    <G testID="map-static-layer">
      {pts.length >= 2 ? (
        <Polyline
          points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={palette.textSecondary}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {stops.map((stop) => {
        if (!stop.position) return null;
        const p = project(stop.position);
        if (stop.is_turning_point) {
          return (
            <Polygon
              key={`s-${stop.seq}`}
              testID="map-turning"
              points={`${p.x},${p.y - 7} ${p.x + 7},${p.y} ${p.x},${p.y + 7} ${p.x - 7},${p.y}`}
              fill={palette.warning}
            />
          );
        }
        const terminal = stop === first || stop === last;
        return terminal ? (
          <Circle key={`s-${stop.seq}`} cx={p.x} cy={p.y} r={6} fill={palette.text} />
        ) : (
          <Circle key={`s-${stop.seq}`} cx={p.x} cy={p.y} r={4} fill={palette.background} stroke={palette.textSecondary} strokeWidth={2} />
        );
      })}
      {selectedStopSeq !== null
        ? stops
            .filter((s) => s.seq === selectedStopSeq && s.position)
            .map((s) => {
              const p = project(s.position as LatLng);
              return (
                <Circle key="selected" testID="map-selected" cx={p.x} cy={p.y} r={9} fill="none" stroke={palette.accent} strokeWidth={3} />
              );
            })
        : null}
      {labels.map((l) => (
        <G key={l.key}>
          <SvgText
            x={l.point.x + 8}
            y={l.point.y}
            fontSize={Typography.bodySmall.fontSize}
            stroke={palette.background}
            strokeWidth={3}
            fill={palette.background}>
            {l.text}
          </SvgText>
          <SvgText x={l.point.x + 8} y={l.point.y} fontSize={Typography.bodySmall.fontSize} fill={palette.text}>
            {l.text}
          </SvgText>
        </G>
      ))}
    </G>
  );
});

const BusMarker = memo(function BusMarker({
  bus,
  point,
  stale,
  label,
  onPress,
}: {
  bus: Bus;
  point: Point;
  stale: boolean;
  label: string;
  onPress: (bus: Bus) => void;
}) {
  return (
    <Pressable
      testID={`bus-marker-${bus.vehicle_id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onPress(bus)}
      style={[styles.marker, { left: point.x - TOUCH_TARGET / 2, top: point.y - TOUCH_TARGET / 2 }]}>
      <BusDot stale={stale} lastBus={bus.is_last_bus} />
    </Pressable>
  );
});

/** Key-free SVG route diagram (FR-08). Buses are RN buttons on top: 24 visible, 48 touch. */
export function SvgRouteMap({
  path,
  stops,
  buses,
  routeName,
  selectedStopSeq,
  stale,
  onPressBus,
  onPressStop,
  onShowList,
}: RouteMapViewProps) {
  const { t } = useTranslation();
  const palette = usePalette();
  const [size, setSize] = useState<Size | null>(null);

  const bounds = useMemo(() => computeBounds([...path, ...stops.map((s) => s.position)]), [path, stops]);
  const project = useMemo(
    () => (bounds && size ? makeProjector(bounds, size) : null),
    [bounds, size],
  );
  const stopPoints = useMemo(
    () =>
      project
        ? stops.filter((s) => s.position).map((stop) => ({ stop, point: project(stop.position as LatLng) }))
        : [],
    [project, stops],
  );

  const labels = useMemo(() => {
    if (!project || stops.length === 0) return [];
    const first = stops[0];
    const last = stops[stops.length - 1];
    const circular = first.id === last.id;
    const out: Label[] = [];
    const add = (stop: Stop, text: string, priority: number) => {
      if (stop.position) out.push({ key: `${priority}-${stop.seq}`, text, point: project(stop.position), priority });
    };
    if (circular) add(first, t('map.startEnd', { name: first.name }), 2);
    else {
      add(first, t('map.start', { name: first.name }), 2);
      add(last, t('map.end', { name: last.name }), 1);
    }
    stops.filter((s) => s.is_turning_point).forEach((s) => add(s, t('map.turning', { name: s.name }), 3));
    stops.filter((s) => s.seq === selectedStopSeq).forEach((s) => add(s, s.name, 4));
    return layoutLabels(out);
  }, [project, stops, selectedStopSeq, t]);

  const placed = useMemo(() => {
    if (!project) return { markers: [] as { bus: Bus; point: Point }[], unplaced: 0 };
    let unplaced = 0;
    const markers: { bus: Bus; point: Point }[] = [];
    for (const bus of buses) {
      const at = busLatLng(bus, stops);
      if (at) markers.push({ bus, point: project(at) });
      else unplaced += 1;
    }
    return { markers, unplaced };
  }, [project, buses, stops]);

  if (!canDrawMap(path, stops)) {
    return null;
  }

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0 && (width !== size?.width || height !== size?.height)) setSize({ width, height });
  };

  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'activate') onShowList();
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.canvas} onLayout={onLayout} testID="route-map">
        <Pressable
          style={StyleSheet.absoluteFill}
          accessible
          accessibilityLabel={t('map.a11y', { stops: stops.length, buses: buses.length })}
          accessibilityActions={[{ name: 'activate', label: t('map.showList') }]}
          onAccessibilityAction={onAction}
          onPress={(e) => {
            const stop = nearestStop(stopPoints, { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
            if (stop) onPressStop(stop);
          }}>
          {size && project ? (
            <Svg width={size.width} height={size.height}>
              <StaticLayer
                path={path}
                stops={stops}
                project={project}
                palette={palette}
                selectedStopSeq={selectedStopSeq}
                labels={labels}
              />
            </Svg>
          ) : null}
        </Pressable>
        {placed.markers.map(({ bus, point }) => (
          <BusMarker
            key={bus.vehicle_id}
            bus={bus}
            point={point}
            stale={stale}
            label={busA11yLabel(t, routeName, bus, stops)}
            onPress={onPressBus}
          />
        ))}
      </View>
      <View style={[styles.legend, { borderTopColor: palette.border }]}>
        {placed.unplaced > 0 ? (
          <AppText variant="bodySmall">{t('map.unplaced', { count: placed.unplaced })}</AppText>
        ) : null}
        <View style={styles.legendRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <BusDot stale={false} size={16} />
          <AppText variant="bodySmall">{t('map.legendBus')}</AppText>
          <View style={[styles.diamond, { backgroundColor: palette.warning }]} />
          <AppText variant="bodySmall">{t('map.legendTurning')}</AppText>
          <View style={[styles.ring, { borderColor: palette.accent }]} />
          <AppText variant="bodySmall">{t('map.legendSelected')}</AppText>
        </View>
        <AppText variant="bodySmall" color="textSecondary">
          {t('map.legendHint')}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  canvas: { flex: 1, minHeight: 240 },
  marker: {
    position: 'absolute',
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legend: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, gap: Spacing.xs, borderTopWidth: StyleSheet.hairlineWidth },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  diamond: { width: 10, height: 10, transform: [{ rotate: '45deg' }] },
  ring: { width: 14, height: 14, borderRadius: Radius.full, borderWidth: 3 },
});
