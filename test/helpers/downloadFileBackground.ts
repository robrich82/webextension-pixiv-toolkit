/**
 * Plays the background's side of `Downloader`'s `DownloadFile` ports, speaking
 * the protocol of `src/background/services/DownloadFileService.ts`. Each request
 * waits until the spec answers it, so a spec decides when, and how, a file ends.
 * It also answers `download:saveFile` (see answerSaves()); a spec whose own
 * listener answers some saves must exclude them with leaveSaves().
 */
import browser from '../doubles/browser';
import type { FakePort } from '../doubles/browser';
import type { RequestOptions } from '@/modules/Net/Request';

/** The args of a `download:saveFile` message. */
interface SaveArgs {
  url: string;
  filename: string;
}

type SavePredicate = (save: SaveArgs) => boolean;

/** A file a `Downloader` asked for, which the spec answers. */
interface FileRequest {
  url: string;
  options: RequestOptions;
  port: FakePort;
  complete(body?: string | Uint8Array, mimeType?: string): void;
  fail(error?: string): void;
}

/**
 * Answers `download:saveFile` as the background does: it starts a download and
 * answers with its id, or answers nothing for a save it couldn't make. Set `fail`
 * to pick which saves fail. A download stays `in_progress` until the spec ends it
 * with `browser._fake.finishDownload(id)`.
 */
export function answerSaves() {
  const answerer: {
    saves: (SaveArgs & { downloadId?: number })[];
    fail: SavePredicate;
    leave: SavePredicate;
  } = {
    /** The args of every save asked for, in order, with the `downloadId` it got. */
    saves: [],
    fail: () => false,
    /** Saves left for another listener to answer. */
    leave: () => false
  };
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.to === 'ws' && message.action === 'download:saveFile' && !answerer.leave(message.args)) {
      const save: SaveArgs & { downloadId?: number } = { ...message.args };
      answerer.saves.push(save);

      if (answerer.fail(message.args)) {
        sendResponse(undefined);
      } else {
        browser.downloads.download(message.args).then(downloadId => {
          save.downloadId = downloadId;
          sendResponse(downloadId);
        });
      }

      return true;
    }
  });

  return answerer;
}

export type DownloadFileBackground = ReturnType<typeof fakeDownloadFileBackground>;

export function fakeDownloadFileBackground() {
  const requests: FileRequest[] = [];
  const aborted: (string | undefined)[] = [];
  const saveAnswerer = answerSaves();

  browser.runtime.onConnect.addListener(port => {
    if (port.name !== 'DownloadFile') {
      return;
    }

    port.onMessage.addListener(message => {
      if (message.action === 'download') {
        requests.push({
          url: message.url,
          options: message.options,
          port,
          complete(body = 'file', mimeType = 'image/png') {
            const data = `data:${mimeType};base64,${Buffer.from(body as string).toString('base64')}`;
            port.postMessage({ event: 'complete', data: { data, mimeType } });
          },
          fail(error = 'network error') {
            port.postMessage({ event: 'error', data: { error } });
          }
        });
      } else if (message.action === 'abort') {
        aborted.push(requests.find(request => request.port === port)?.url);
        port.postMessage({ event: 'abort' });
      }
    });
  });

  return {
    requests,
    /** The latest request for `url`; throws if there is none yet. */
    request(url: string): FileRequest {
      const latest = requests.filter(request => request.url === url).pop();

      if (!latest) {
        throw new Error(`No request for ${url}`);
      }

      return latest;
    },
    /** The url of each request the page aborted, in order. */
    aborted,
    saves: saveAnswerer.saves,
    /** Pick which saves the background can't make. */
    failSaves(predicate: SavePredicate) {
      saveAnswerer.fail = predicate;
    },
    /** Leave some saves for the spec's own listener to answer. */
    leaveSaves(predicate: SavePredicate) {
      saveAnswerer.leave = predicate;
    }
  };
}
