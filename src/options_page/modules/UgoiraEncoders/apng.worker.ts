import { encodeApngFrame } from './apngFrame';
import { decodePng, isPng } from './png';
import type { DecodedPng } from './png';
import type { ApngJob, ApngResult, Pixels, Size, WorkerAnswer } from './types';

/** A frame's RGBA pixels, and when fflate inflated a PNG's image data, why the browser refused to. */
type DecodedFrame = Size & { pixels: Pixels } & Pick<DecodedPng, 'refused'>;

async function decodeInBrowser(image: Blob, colorSpaceConversion: 'none' | 'default'): Promise<DecodedFrame> {
  const bitmap = await createImageBitmap(image, { colorSpaceConversion });
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;

  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return { pixels: context.getImageData(0, 0, width, height).data, width, height };
}

/**
 * With `exact`, PNGs are decoded by png.ts with their colours as stored, for the APNG to carry their
 * colour chunks; a canvas would premultiply semi-transparent pixels. A PNG png.ts won't take goes
 * through the browser with its colours as stored. Everything else, JPEGs included, goes through the
 * browser converted to sRGB.
 * @param frame The 1-based frame number to log with when png.ts refuses it or fflate
 *   inflates it; none, no logging
 */
async function decode(image: Blob, exact: boolean, frame?: number): Promise<DecodedFrame> {
  if (exact && isPng(new Uint8Array(await image.slice(0, 8).arrayBuffer()))) {
    let decoded: DecodedPng;

    try {
      decoded = await decodePng(new Uint8Array(await image.arrayBuffer()));
    } catch (pngError) {
      if (frame) {
        console.warn('png.ts could not decode APNG frame', frame, 'so the browser decodes it', pngError);
      }

      return decodeInBrowser(image, 'none').catch(error => {
        throw new Error(
          `${(pngError as Error).message}; the browser could not decode it either (${error.name}: ${error.message})`,
          { cause: error }
        );
      });
    }

    if (frame && decoded.refused) {
      console.info(
        'APNG frame',
        frame,
        'was inflated with fflate, as the browser refused its image data:',
        decoded.refused
      );
    }

    return decoded;
  }

  return decodeInBrowser(image, 'default');
}

async function encode({ index, image, previous, alpha, exact }: ApngJob): Promise<ApngResult> {
  const { pixels, width, height } = await decode(image, exact, index + 1);
  // Decoding the previous frame here too keeps every frame independent of the other workers. If it
  // won't decode, this frame is stored whole, and the previous frame's own job warns about png.ts
  // and reports the error.
  const before =
    previous &&
    (await decode(previous, exact).catch(error => {
      console.warn('APNG frame', index + 1, 'is stored whole: the frame before it would not decode', error);
      return null;
    }));
  const sameSize = before?.width === width && before?.height === height;
  const frame = await encodeApngFrame({ pixels, previous: sameSize ? before.pixels : null, width, height, alpha });

  return { ...frame, frameWidth: width, frameHeight: height };
}

/**
 * Encodes each frame it is sent, { index, image, previous, alpha, exact }, into the APNG frame apng.ts
 * muxes, and answers { index, result } or { index, error }. Whatever it can't answer goes to
 * reportError(), which reaches the page's onerror; a rejection here would not.
 */
self.onmessage = ({ data }: MessageEvent<ApngJob>) =>
  encode(data)
    .then(result =>
      self.postMessage({ index: data.index, result } satisfies WorkerAnswer<ApngResult>, [result.data.buffer])
    )
    .catch(error => {
      console.error('Could not encode APNG frame', data ? data.index + 1 : data, error);
      self.postMessage({ index: data?.index, error: String(error) } satisfies WorkerAnswer<ApngResult>);
    })
    .catch(error => reportError(error));

self.onmessageerror = () => reportError(new Error('The APNG worker could not read a frame'));
