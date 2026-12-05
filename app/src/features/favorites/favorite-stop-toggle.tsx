import { useTranslation } from 'react-i18next';

import type { StopSummary } from '@/api/types';
import { HeaderIconButton } from '@/components/header-icon-button';
import { useSnackbar } from '@/components/snackbar';
import { usePalette } from '@/constants/theme';

import { favoriteStopActions, useIsFavoriteStop } from './favorite-stops-store';

/** S08 header star (03 §10-3-2): togglebutton + checked; focus stays, the snackbar announces. */
export function FavoriteStopToggle({ stop }: { stop: StopSummary }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const snackbar = useSnackbar();
  const checked = useIsFavoriteStop(stop.id);
  return (
    <HeaderIconButton
      testID="favorite-stop-toggle"
      role="togglebutton"
      checked={checked}
      icon={checked ? 'star' : 'starOutline'}
      color={checked ? palette.accent : palette.text}
      label={t('board.favorite')}
      onPress={() => {
        const result = favoriteStopActions.toggle(stop);
        snackbar.show(
          t(result === 'added' ? 'board.favAdded' : result === 'removed' ? 'board.favRemoved' : 'board.favLimit'),
        );
      }}
    />
  );
}
