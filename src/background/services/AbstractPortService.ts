import { RuntimeError } from '@/errors';
import AbstractService from './AbstractService';

export type Port = chrome.runtime.Port;

/** A message from a port, as `onMessage` gets it: what was posted, or `{}` for a falsy message, with the port it came on. */
export type PortMessage = object & { port: Port };

/**
 * @class
 */
class AbstractPortService extends AbstractService {
  ports: Map<Port, Port> = new Map();

  /** Optional: each message from one of the ports. */
  onMessage?(message: PortMessage): void;

  /** Optional: a port that closed, before it's forgotten. */
  onDisconnect?(port: Port): void;

  /**
   * Append to port to collection and start listen events
   */
  appendPort(port: Port): void {
    if (!this.ports.has(port)) {
      this.ports.set(port, port);
    }

    /**
     * Listen port `onMessage` event and pass the arguments to service's
     * `onMessage` method if there is one.
     */
    // Not `unknown`: with this spelling, replacing a falsy message with `{}` narrows null away.
    port.onMessage.addListener((message: {} | null | undefined, port: Port) => {
      if (!message) {
        message = {};
      }

      if (typeof message !== 'object') {
        throw new RuntimeError('The message type must be object');
      }

      if (this.onMessage && typeof this.onMessage === 'function') {
        this.onMessage.call(this, Object.assign(message, { port }));
      }
    });

    /**
     * Delete the port from port collection when it disconnect.
     */
    port.onDisconnect.addListener(port => {
      if (typeof this.onDisconnect === 'function') {
        this.onDisconnect.call(this, port);
      }

      this.ports.delete(port);
    });
  }

  /**
   * Boradcast message to every ports
   */
  boradcast(message: unknown): void {
    this.ports.forEach(port => {
      port.postMessage(message);
    });
  }
}

export default AbstractPortService;
