import { FlashList } from '@shopify/flash-list';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useRouteSearch } from '@/api/queries';
import { RouteRow } from '@/components/route-row';
import { StateView } from '@/components/state-view';
import { Spacing, usePalette } from '@/constants/theme';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

export default function SearchScreen() {
  const { t } = useTranslation();
  const palette = usePalette();
  const [input, setInput] = useState('');
  const query = useDebouncedValue(input.trim(), 300);
  const search = useRouteSearch(query);

  let body: React.ReactNode;
  if (!query) {
    body = <StateView kind="message" text={t('search.hint')} />;
  } else if (search.isPending) {
    body = <StateView kind="loading" />;
  } else if (search.isError) {
    body = <StateView kind="error" error={search.error} onRetry={() => search.refetch()} />;
  } else if (search.data.length === 0) {
    body = <StateView kind="message" text={t('search.empty', { query })} />;
  } else {
    body = (
      <FlashList
        data={search.data}
        keyExtractor={(route) => route.id}
        renderItem={({ item }) => <RouteRow route={item} />}
        keyboardShouldPersistTaps="handled"
      />
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: palette.background }]}>
      <View style={styles.searchBar}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={t('search.placeholder')}
          placeholderTextColor={palette.textSecondary}
          keyboardType="default"
          autoCorrect={false}
          autoCapitalize="characters"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel={t('search.placeholder')}
          style={[styles.input, { backgroundColor: palette.surface, color: palette.text }]}
        />
      </View>
      <View style={styles.body}>{body}</View>
      <Text style={[styles.source, { color: palette.textSecondary }]}>{t('source')}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchBar: { padding: Spacing.lg },
  input: { borderRadius: 10, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, fontSize: 17 },
  body: { flex: 1 },
  source: { fontSize: 11, textAlign: 'center', paddingVertical: Spacing.sm },
});
