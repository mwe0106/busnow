import { addRecent, removeRecent, type RecentItem } from '@/features/favorites/recent-store';
import { route472 } from '@/test-utils/fixtures';

const r = (id: number) => ({ ...route472, id: String(990000100 + id), name: String(id) });
const at = '2026-12-03T00:00:00.000Z';

describe('recent routes (FR-03)', () => {
  it('adds the new route on top and drops the oldest when an 11th arrives [AC-05-3]', () => {
    let items: RecentItem[] = [];
    for (let i = 1; i <= 10; i += 1) items = addRecent(items, r(i), at);
    expect(items).toHaveLength(10);
    expect(items[9].route.name).toBe('1');
    items = addRecent(items, r(11), at);
    expect(items).toHaveLength(10);
    expect(items[0].route.name).toBe('11');
    expect(items.some((i) => i.route.name === '1')).toBe(false);
  });

  it('moves an existing route to the top without duplicates [AC-05-4]', () => {
    let items: RecentItem[] = [];
    items = addRecent(items, r(1), at);
    items = addRecent(items, r(2), at);
    items = addRecent(items, r(1), at);
    expect(items.map((i) => i.route.name)).toEqual(['1', '2']);
  });

  it('removes one', () => {
    const items = addRecent(addRecent([], r(1), at), r(2), at);
    expect(removeRecent(items, r(2).id).map((i) => i.route.name)).toEqual(['1']);
  });
});
