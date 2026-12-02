import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { Bus, Stop } from '@/api/types';
import { CongestionBadge, LastBusBadge } from '@/components/badges';
import { BottomSheet } from '@/components/bottom-sheet';
import { Button } from '@/components/button';
import { AppText } from '@/components/text';
import { Spacing } from '@/constants/theme';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row} accessible>
      <AppText variant="bodyMedium" color="textSecondary" style={styles.label}>
        {label}
      </AppText>
      <View style={styles.value}>{children}</View>
    </View>
  );
}

/**
 * Bus info sheet (03 §4). Content follows the 15 s refresh; if the bus disappears the sheet stays
 * open and says so.
 */
export function BusSheet({
  routeName,
  bus,
  visible,
  stops,
  onClose,
  onOpenStop,
}: {
  routeName: string;
  bus: Bus | null;
  visible: boolean;
  stops: Stop[];
  onClose: () => void;
  onOpenStop: (stop: Stop) => void;
}) {
  const { t } = useTranslation();
  const here = bus ? stops.find((s) => s.seq === bus.stop_seq) : undefined;
  const next = bus ? stops.find((s) => s.seq === bus.stop_seq + 1) : undefined;
  return (
    <BottomSheet
      visible={visible}
      title={t('bus.sheetTitle', { route: routeName })}
      onClose={onClose}
      testID="bus-sheet"
      closeTestID="bus-sheet-close">
      {!bus ? (
        <AppText variant="bodyLarge" accessibilityLiveRegion="polite">
          {t('bus.gone')}
        </AppText>
      ) : (
        <>
          <Row label={t('bus.plate')}>
            <AppText variant="bodyLarge" tabular>
              {bus.plate_no ? `${bus.plate_no.slice(-4)} (${bus.plate_no})` : t('bus.noPlate')}
            </AppText>
          </Row>
          <Row label={t('bus.congestion')}>
            <CongestionBadge level={bus.congestion} />
          </Row>
          <Row label={t('bus.lowFloorRow')}>
            <AppText variant="bodyLarge">{bus.low_floor ? t('bus.yes') : t('bus.no')}</AppText>
          </Row>
          {bus.is_last_bus ? (
            <Row label={t('bus.lastBus')}>
              <LastBusBadge />
            </Row>
          ) : null}
          <Row label={t('bus.current')}>
            <AppText variant="bodyLarge">
              {here
                ? bus.at_stop
                  ? t('bus.currentAtStop', { stop: here.name })
                  : t('bus.currentMoving', { stop: here.name })
                : t(bus.at_stop ? 'bus.atStop' : 'bus.moving')}
            </AppText>
          </Row>
          <Row label={t('bus.next')}>
            <AppText variant="bodyLarge">
              {next ? `${next.name}${next.ars_id ? ` (${next.ars_id})` : ''}` : t('bus.none')}
            </AppText>
          </Row>
          {next ? (
            <Button variant="outlined" fullWidth label={t('bus.viewNextStop')} onPress={() => onOpenStop(next)} />
          ) : null}
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, minHeight: 40 },
  label: { minWidth: 112 },
  value: { flexShrink: 1, flexGrow: 1 },
});
