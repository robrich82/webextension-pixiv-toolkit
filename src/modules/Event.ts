/** Each event's name, mapped to the arguments its listeners take. */
export type EventMap = Record<string, unknown[]>;

export type Listener<Args extends unknown[] = unknown[]> = (...args: Args) => unknown;

interface Registration<Args extends unknown[]> {
  caller: Listener<Args>;
  thisArg: unknown;
}

class Event<Events extends { [Name in keyof Events]: unknown[] } = EventMap> {
  declare target: unknown;
  declare events: { [Name in keyof Events]?: Registration<Events[Name]>[] };

  constructor(target?: unknown) {
    this.target = target;
    this.events = {};
  }

  addListener<Name extends keyof Events>(eventName: Name, listener: Listener<Events[Name]>, thisArg?: unknown): void {
    if (undefined === this.events[eventName]) {
      this.events[eventName] = [];
    }

    this.events[eventName]!.push({
      caller: listener,
      thisArg: !thisArg ? this.target : thisArg
    });
  }

  addExclusiveListener<Name extends keyof Events>(
    eventName: Name,
    listener: Listener<Events[Name]>,
    thisArg?: unknown
  ): void {
    this.events[eventName] = [];

    this.events[eventName]!.push({
      caller: listener,
      thisArg: !thisArg ? this.target : thisArg
    });
  }

  /** Adds `listener` unless `eventName` already has one; throws if it has never had any. */
  addConstListener<Name extends keyof Events>(
    eventName: Name,
    listener: Listener<Events[Name]>,
    thisArg?: unknown
  ): void {
    if (this.events[eventName]!.length < 1) {
      this.events[eventName]!.push({
        caller: listener,
        thisArg: !thisArg ? this.target : thisArg
      });
    }
  }

  /** Calls each of `eventName`'s listeners with `args`, or with none when `args` isn't an array. */
  dispatch<Name extends keyof Events>(eventName: Name, args?: Events[Name]): void {
    let newArgs = Object.prototype.toString.call(args) === '[object Array]' ? args! : [];

    if (this.events[eventName]) {
      this.events[eventName]!.forEach(listener => {
        listener.caller.apply(listener.thisArg, newArgs as Events[Name]);
      });
    }
  }

  removeEventListener<Name extends keyof Events>(eventName: Name, listener: Listener<Events[Name]>): void {
    if (this.events[eventName]) {
      this.events[eventName]!.forEach((eventListener, i) => {
        if (eventListener.caller === listener) {
          delete this.events[eventName]![i];
        }
      });
    }
  }

  removeListener<Name extends keyof Events>(eventName: Name, listener: Listener<Events[Name]>): void {
    this.removeEventListener(eventName, listener);
  }

  removeEventListeners<Name extends keyof Events>(eventName: Name): void {
    this.events[eventName] = [];
  }
}

export default Event;
