import browser from './doubles/browser';
import AbstractPortService from '../src/background/services/AbstractPortService';
import { RuntimeError } from '../src/errors';

class EchoService extends AbstractPortService {
  messages = [];
  disconnected = [];

  onMessage(message) {
    this.messages.push(message);
  }

  onDisconnect(port) {
    this.disconnected.push(port);
  }
}

let service;
let backgroundPorts;

beforeEach(() => {
  service = new EchoService();
  backgroundPorts = [];
  browser.runtime.onConnect.addListener(port => {
    backgroundPorts.push(port);
    service.appendPort(port);
  });
});

test('hands each message to onMessage with the port it came on', async () => {
  const client = browser.runtime.connect({ name: 'Echo' });
  client.postMessage({ action: 'ping' });
  client.postMessage(null);
  await browser._fake.flush();

  expect(service.messages).toEqual([{ action: 'ping', port: backgroundPorts[0] }, { port: backgroundPorts[0] }]);
});

test('broadcasts to every open port, and forgets a port once it disconnects', async () => {
  const first = browser.runtime.connect({ name: 'Echo' });
  const second = browser.runtime.connect({ name: 'Echo' });
  const received = [];
  second.onMessage.addListener(message => received.push(message));
  await browser._fake.flush();

  first.disconnect();
  await browser._fake.flush();

  expect(service.disconnected).toEqual([backgroundPorts[0]]);
  expect([...service.ports.keys()]).toEqual([backgroundPorts[1]]);

  service.boradcast({ event: 'hello' });
  await browser._fake.flush();

  expect(received).toEqual([{ event: 'hello' }]);
});

test('throws a RuntimeError for a message that is not an object', () => {
  let listener;
  const port = {
    onMessage: { addListener: fn => (listener = fn) },
    onDisconnect: { addListener: () => {} }
  };

  service.appendPort(port);

  expect(() => listener('ping', port)).toThrow(RuntimeError);
  expect(() => listener('ping', port)).toThrow('The message type must be object');
  expect(service.messages).toEqual([]);
});
