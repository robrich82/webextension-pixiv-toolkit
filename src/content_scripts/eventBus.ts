import type { PageData } from './modules/PageFilter';

/** Each event's payload; undefined for an event without one. */
interface EventBusPayloads {
  /** The page navigated to, once its resource is loaded; null when leaving a page. */
  pagechange: PageData | null;
  /** The page's post is locked for this session, so it has no resource. */
  pagerestricted: undefined;
}

type EventType = keyof EventBusPayloads;

type Listener<Type extends EventType> = (payload: EventBusPayloads[Type]) => void;

export interface EventBus {
  $on<Type extends EventType>(type: Type, listener: Listener<Type>): void;
  $emit<Type extends EventType>(
    type: Type,
    ...payload: undefined extends EventBusPayloads[Type] ? [] : [payload: EventBusPayloads[Type]]
  ): void;
}

/** The content script's event bus: `$on` and a single-payload `$emit`, which is all it uses. */
export function createEventBus(): EventBus {
  const listeners = new Map<EventType, ((payload: unknown) => void)[]>();

  return {
    $on(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener as (payload: unknown) => void]);
    },

    $emit(type: EventType, payload?: unknown) {
      for (const listener of listeners.get(type) ?? []) {
        listener(payload);
      }
    }
  };
}
