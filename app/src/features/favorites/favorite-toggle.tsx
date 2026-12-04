import { useTranslation } from 'react-i18next';

import type { RouteSummary } from '@/api/types';
import { HeaderIconButton } from '@/components/header-icon-button';
import { useSnackbar } from '@/components/snackbar';
import { usePalette } from '@/constants/theme';

import { favoriteActions, useIsFavorite } from './favorites-store';

/** Header star (03 §3-9): togglebutton + checked, filled accent star vs outline (shape too). */
export function FavoriteToggle({ route }: { route: RouteSummary }) {
  const { t } = useTranslation();
  const palette = usePalette();
  const snackbar = useSnackbar();
  const checked = useIsFavorite(route.id);
  return (
    <HeaderIconButton
      testID="favorite-toggle"
      role="togglebutton"
      checked={checked}
      icon={checked ? 'star' : 'starOutline'}
      color={checked ? palette.accent : palette.text}
      label={t('route.favorite')}
      onPress={() => {
        const result = favoriteActions.toggle(route);
        snackbar.show(
          t(result === 'added' ? 'route.favoriteAdded' : result === 'removed' ? 'route.favoriteRemoved' : 'route.favoriteFull'),
        );
      }}
    />
  );
}
