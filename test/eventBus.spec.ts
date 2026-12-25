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

  test('passes only the first payload', () => {
    const bus = createEventBus();
    const listener = vi.fn();

    bus.$on('pagechange', listener);
    // @ts-expect-error $emit takes one payload
    bus.$emit('pagechange', { url: 'u', type: 'illust' }, 'dropped');

    expect(listener.mock.calls).toEqual([[{ url: 'u', type: 'illust' }]]);
  });

  test('emitting a type with no listeners does nothing', () => {
    expect(() => createEventBus().$emit('pagerestricted')).not.toThrow();
  });

  test('a function registered twice runs twice, as it did under mitt', () => {
    const bus = createEventBus();
    const listener = vi.fn();

    bus.$on('pagerestricted', listener);
    bus.$on('pagerestricted', listener);
    bus.$emit('pagerestricted');

    expect(listener).toHaveBeenCalledTimes(2);
  });

  test('a listener added during an emit runs from the next emit', () => {
    const bus = createEventBus();
    const later = vi.fn();

    bus.$on('pagerestricted', () => bus.$on('pagerestricted', later));
    bus.$emit('pagerestricted');
    expect(later).not.toHaveBeenCalled();

    bus.$emit('pagerestricted');
    expect(later).toHaveBeenCalledOnce();
  });
});
