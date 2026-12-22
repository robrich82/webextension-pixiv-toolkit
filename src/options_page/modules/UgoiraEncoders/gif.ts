import { gifDelays, joinGif } from './gifFrame';
import { encodeInWorkers } from './pool';
import type { EncodeOptions, EncodedFile, GifJob } from './types';

const createGifWorker = () => new Worker(new URL('./gif.worker.ts', import.meta.url));

/**
 * Encodes the frames as a looping GIF, each frame quantised to its own 256 colours and shown for
 * its own delay, in a pool of workers.
 * @param options.createWorker A worker running gif.worker.ts
 */
export async function encodeGif({
  frames,
  onProgress,
  signal,
  createWorker = createGifWorker
}: EncodeOptions & { createWorker?: () => Worker }): Promise<EncodedFile<Uint8Array<ArrayBuffer>>> {
  const delays = gifDelays(frames.map(frame => frame.delay));
  const chunks = await encodeInWorkers<GifJob, Uint8Array<ArrayBuffer>>({
    name: 'GIF',
    count: frames.length,
    message: index => ({ index, image: frames[index].image, delay: delays[index], first: index === 0 }),
    createWorker,
    onProgress,
    signal
  });

  return { data: joinGif(chunks), mimeType: 'image/gif', extension: 'gif' };
}
