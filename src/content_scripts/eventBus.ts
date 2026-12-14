type Listener = (payload?: unknown) => void;

export interface EventBus {
  $on(type: string, listener: Listener): void;
  $emit(type: string, payload?: unknown): void;
}

/** The content script's event bus: `$on` and a single-payload `$emit`, which is all it uses. */
export function createEventBus(): EventBus {
  const listeners = new Map<string, Listener[]>();

  return {
    $on(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },

    $emit(type, payload) {
      for (const listener of listeners.get(type) ?? []) {
        listener(payload);
      }
    }
  };
}
