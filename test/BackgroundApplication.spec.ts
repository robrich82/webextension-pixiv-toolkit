/**
 * The background Application: what it sets up at boot, and how it hands out services.
 */
import browser from './doubles/browser';
import Application from '@/background/Application';
import DownloadService from '@/background/services/DownloadService';
import ServiceProvider from '@/background/services/ServiceProvider';
import services from '@/background/services';
import { RuntimeError } from '@/errors';

let app: Application;

beforeEach(() => {
  Application.instance = undefined;
  for (const Service of Object.values(services)) {
    Service.instance = undefined;
  }
  // The fake drops every listener between tests, so the listener must register again.
  DownloadService.onDeterminingFilenameListenered = false;
  app = Application.createApp();
});

test('listens for downloads.onDeterminingFilename once it has booted', async () => {
  expect(browser.downloads.onDeterminingFilename.hasListeners()).toBe(false);

  await app.onBeforeBoot();

  expect(browser.downloads.onDeterminingFilename.hasListeners()).toBe(true);
});

test.each(Object.keys(services) as (keyof typeof services)[])(
  '%s is one instance, whichever case its name is asked for in',
  className => {
    const name = className.replace(/Service$/, '');
    const lower = name.charAt(0).toLowerCase() + name.substring(1);

    const service = app.getService(lower);

    expect(app.getService(name)).toBe(service);
    expect(services[className].getService()).toBe(service);
  }
);

test('throws a RuntimeError for a service that does not exist', () => {
  expect(() => ServiceProvider.createService('nope', app)).toThrow(RuntimeError);
});
