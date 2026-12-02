import { resources } from '@/i18n/resources';

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('translations', () => {
  const reference = keys(resources.ko).sort();

  it.each(Object.keys(resources))('%s has exactly the same keys as ko', (lang: string) => {
    expect(keys(resources[lang as keyof typeof resources]).sort()).toEqual(reference);
  });

  it.each(Object.keys(resources))('%s keeps every {{placeholder}} of ko', (lang: string) => {
    const strings = resources[lang as keyof typeof resources];
    const get = (obj: unknown, path: string) =>
      path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], obj) as string;
    for (const key of reference) {
      const wanted = get(resources.ko, key).match(/{{\w+}}/g)?.sort() ?? [];
      const actual = get(strings, key).match(/{{\w+}}/g)?.sort() ?? [];
      expect({ key, placeholders: actual }).toEqual({ key, placeholders: wanted });
    }
  });
});
