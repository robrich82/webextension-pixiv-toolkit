import { encodeGifFrame } from './gifFrame';
import type { GifJob, WorkerAnswer } from './types';

/** @returns The frame's GIF chunk */
async function encode({ image, delay, first }: GifJob): Promise<Uint8Array<ArrayBuffer>> {
  const bitmap = await createImageBitmap(image);
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;

  // Not drawn over black, as the videos are: encodeGifFrame() keeps transparency. The canvas premultiplies,
  // which moves a colour by 1 or 2 at the alphas the GIF keeps opaque (128 and up).
  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return encodeGifFrame(context.getImageData(0, 0, width, height).data, width, height, { delay, first });
}

/**
 * Encodes each frame it is sent, { index, image, delay, first }, into the GIF chunk gif.ts joins,
 * and answers { index, result: chunk } or { index, error }. Whatever it can't answer goes to reportError(),
 * which reaches the page's onerror; a rejection here would not.
 */
self.onmessage = ({ data }: MessageEvent<GifJob>) =>
  encode(data)
    .then(chunk =>
      self.postMessage({ index: data.index, result: chunk } satisfies WorkerAnswer<Uint8Array>, [chunk.buffer])
    )
    .catch(error => {
      console.error('Could not encode GIF frame', data?.index, error);
      // "EncodingError: The source image cannot be decoded."
      self.postMessage({ index: data?.index, error: String(error) } satisfies WorkerAnswer<Uint8Array>);
    })
    .catch(error => reportError(error));

self.onmessageerror = () => reportError(new Error('The GIF worker could not read a frame'));
