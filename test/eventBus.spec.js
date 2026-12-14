import { createEventBus } from '@/content_scripts/eventBus';

describe('createEventBus', () => {
  test('calls every listener of the emitted type with the payload', () => {
    const bus = createEventBus();
    const first = vi.fn();
    const second = vi.fn();
    const other = vi.fn();

    bus.$on('pagechange', first);
    bus.$on('pagechange', second);
    bus.$on('pagerestricted', other);
    bus.$emit('pagechange', { url: 'u', type: 'illust' });

    expect(first).toHaveBeenCalledExactlyOnceWith({ url: 'u', type: 'illust' });
    expect(second).toHaveBeenCalledExactlyOnceWith({ url: 'u', type: 'illust' });
    expect(other).not.toHaveBeenCalled();
  });

  test('emitting a type with no listeners does nothing', () => {
    expect(() => createEventBus().$emit('pagerestricted')).not.toThrow();
  });

  test('$off removes only that listener, and tolerates one never added', () => {
    const bus = createEventBus();
    const kept = vi.fn();
    const removed = vi.fn();

    bus.$on('custom', kept);
    bus.$on('custom', removed);
    bus.$off('custom', removed);
    bus.$off('unknown', removed);
    bus.$emit('custom', 1);

    expect(kept).toHaveBeenCalledExactlyOnceWith(1);
    expect(removed).not.toHaveBeenCalled();
  });

  test('a listener removed during an emit still runs in that round, not the next', () => {
    const bus = createEventBus();
    const later = vi.fn();

    bus.$on('custom', () => bus.$off('custom', later));
    bus.$on('custom', later);
    bus.$emit('custom');
    bus.$emit('custom');

    expect(later).toHaveBeenCalledOnce();
  });
});
