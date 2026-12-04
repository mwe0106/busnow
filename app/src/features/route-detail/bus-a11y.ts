import type { TFunction } from 'i18next';

import type { Bus, Stop } from '@/api/types';
import { congestionKey } from '@/components/badges';

import { plateTail } from './build-stop-items';

/**
 * Screen-reader label of one bus (03 §6-6): "472번 버스, 차량 1234, 혼잡도 보통, 저상버스, 광화문
 * 정류장에 정차 중" / "Last bus 472, vehicle 5678, crowding: …, moving from A to B".
 */
export function busA11yLabel(t: TFunction, routeName: string, bus: Bus, stops: Stop[]): string {
  const here = stops.find((s) => s.seq === bus.stop_seq);
  const next = stops.find((s) => s.seq === bus.stop_seq + 1);
  const tail = plateTail(bus.plate_no);
  const parts = [
    bus.is_last_bus ? t('bus.a11yLastBus', { route: routeName }) : t('bus.a11yBus', { route: routeName }),
    tail ? t('bus.vehicle', { plate: tail }) : t('bus.noPlate'),
    t('bus.a11yCongestion', { level: t(congestionKey(bus.congestion)) }),
    bus.low_floor ? t('bus.a11yLowFloor') : null,
    bus.at_stop
      ? here
        ? t('bus.a11yStoppedAt', { stop: here.name })
        : t('bus.atStop')
      : here && next
        ? t('bus.a11yMoving', { from: here.name, to: next.name })
        : here
          ? t('bus.a11yMovingFrom', { from: here.name })
          : t('bus.moving'),
  ];
  return parts.filter(Boolean).join(', ');
}
