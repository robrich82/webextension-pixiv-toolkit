type Listener = (payload?: unknown) => void;

export interface EventBus {
  $on(type: string, listener: Listener): void;
  $off(type: string, listener: Listener): void;
  $emit(type: string, payload?: unknown): void;
}

/**
 * Stands in for the Vue 2 instance the content script used as an event bus.
 * Only what the app uses: no `$once`, `$off` needs a listener, and `$emit`
 * passes a single payload. Widen it if a caller needs more.
 */
export function createEventBus(): EventBus {
  const listeners = new Map<string, Set<Listener>>();

  return {
    $on(type, listener) {
      let set = listeners.get(type);

      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }

      set.add(listener);
    },

    $off(type, listener) {
      listeners.get(type)?.delete(listener);
    },

    $emit(type, payload) {
      // A copy, so a listener that adds or removes listeners doesn't change this round.
      for (const listener of new Set(listeners.get(type))) {
        listener(payload);
      }
    }
  };
}
