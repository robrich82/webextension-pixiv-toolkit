import {
  BufferTarget,
  CanvasSource,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeVideo
} from 'mediabunny';
import { VIDEO_CODECS, VIDEO_FORMAT_CODECS, codecSettingKey } from './codecs';
import { frameDelay } from './delay';
import type { OutputFormat } from 'mediabunny';
import type { UgoiraCodec, VideoContainer } from './codecs';
import type { EncodeOptions, EncodedFile, Size } from './types';

export { codecSettingKey };

/** The video containers ugoira convert to through WebCodecs. Their codecs are in VIDEO_FORMAT_CODECS. */
export const VIDEO_CONTAINERS: Record<VideoContainer, { createFormat: () => OutputFormat }> = {
  webm: { createFormat: () => new WebMOutputFormat() },
  // MP4 and MOV put the index up front, so a player starts before it has all loaded.
  mp4: { createFormat: () => new Mp4OutputFormat({ fastStart: 'in-memory' }) },
  mov: { createFormat: () => new MovOutputFormat({ fastStart: 'in-memory' }) },
  mkv: { createFormat: () => new MkvOutputFormat() }
};

const QUALITY = new Quality('very-high');

/** H.264 and H.265 encoders refuse odd dimensions. */
const EVEN_DIMENSION_CODECS: readonly UgoiraCodec[] = ['avc', 'hevc'];

/** The offered codecs the container can hold. */
export function containerCodecs(container: VideoContainer): UgoiraCodec[] {
  const supported = VIDEO_CONTAINERS[container].createFormat().getSupportedVideoCodecs();

  return VIDEO_CODECS.filter(codec => supported.includes(codec));
}

/** The size the codec encodes the frames at. */
export function encodedSize(codec: UgoiraCodec, { width, height }: Size): Size {
  if (!EVEN_DIMENSION_CODECS.includes(codec)) {
    return { width, height };
  }

  return { width: width + (width % 2), height: height + (height % 2) };
}

/**
 * The preferred codec when this browser can encode it at this size, or else the first offered codec
 * the container holds that it can.
 */
export async function chooseCodec(container: VideoContainer, preferred: UgoiraCodec, size: Size): Promise<UgoiraCodec> {
  const codecs = containerCodecs(container);
  const candidates = codecs.includes(preferred) ? [preferred, ...codecs.filter(codec => codec !== preferred)] : codecs;

  // One at a time: odd sizes encode at a different size per codec (encodedSize).
  for (const codec of candidates) {
    if (await canEncodeVideo(codec, { ...encodedSize(codec, size), quality: QUALITY })) {
      if (codec !== preferred) {
        console.info(
          `Encoding ${container} as ${codec}: this browser can't encode ${preferred} at ${size.width}x${size.height}`
        );
      }

      return codec;
    }
  }

  // Mediabunny remembers a failed check until the download manager is reloaded.
  throw new Error(
    `This browser can't encode ${container.toUpperCase()} video at ${size.width}x${size.height} ` +
      `(tried ${candidates.join(', ')}). Reload the download manager and retry, or download another format.`
  );
}

/**
 * Each frame's start and length in seconds, from the delays in ms.
 */
export function frameTimes(frames: { delay: number }[]): { timestamp: number; duration: number }[] {
  let elapsed = 0;

  return frames.map(({ delay }) => {
    const ms = frameDelay(delay);
    const time = { timestamp: elapsed / 1000, duration: ms / 1000 };

    elapsed += ms;

    return time;
  });
}

export interface EncodeVideoOptions extends EncodeOptions {
  container: VideoContainer;
  /**
   * The codec to try first (chooseCodec picks another if the browser can't encode it): any string,
   * as it comes from a stored setting. The container's default when unset, or when the container
   * can't hold it.
   */
  codec?: string;
  /**
   * Called with the codec chosen, before encoding starts; `fallback` when this browser can't
   * encode the one asked for.
   */
  onCodec?: (choice: { codec: UgoiraCodec; fallback: boolean }) => void;
}

/**
 * Encodes the frames, each shown for its own delay, as a video.
 */
export async function encodeVideo({
  frames,
  container,
  codec,
  onCodec,
  onProgress,
  signal
}: EncodeVideoOptions): Promise<EncodedFile<ArrayBuffer> & { codec: UgoiraCodec }> {
  const { createFormat } = VIDEO_CONTAINERS[container];
  const { defaultCodec } = VIDEO_FORMAT_CODECS[container];
  const times = frameTimes(frames);
  let bitmap: ImageBitmap | null = await createImageBitmap(frames[0].image);
  const size = { width: bitmap.width, height: bitmap.height };
  let chosen: UgoiraCodec,
    width: number,
    height: number,
    context: OffscreenCanvasRenderingContext2D,
    format: OutputFormat,
    output: Output<OutputFormat, BufferTarget>,
    source: CanvasSource;

  try {
    // A stored codec the container can't hold reads as its default, as on the settings page.
    const preferred = containerCodecs(container).includes(codec as UgoiraCodec) ? (codec as UgoiraCodec) : defaultCodec;
    chosen = await chooseCodec(container, preferred, size);
    onCodec?.({ codec: chosen, fallback: chosen !== preferred });
    ({ width, height } = encodedSize(chosen, size));
    const canvas = new OffscreenCanvas(width, height);
    context = canvas.getContext('2d')!;
    format = createFormat();
    output = new Output({ format, target: new BufferTarget() });
    source = new CanvasSource(canvas, { codec: chosen, quality: QUALITY });
    output.addVideoTrack(source);
  } catch (error) {
    bitmap.close();
    throw signal?.aborted ? signal.reason : error;
  }

  // A pending add() returns early and a finalize() under way finishes, so the abort is checked after each.
  const cancel = () => {
    if (output.state !== 'finalized') {
      output.cancel().catch(() => {});
    }
  };

  signal?.addEventListener('abort', cancel);

  try {
    signal?.throwIfAborted();
    await output.start();

    for (let i = 0; i < frames.length; i++) {
      bitmap ??= await createImageBitmap(frames[i].image);
      // The pad an even size adds stays black, as FFmpeg's did.
      context.fillStyle = '#000';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      bitmap = null;

      signal?.throwIfAborted();
      await source.add(times[i].timestamp, times[i].duration);
      signal?.throwIfAborted();
      onProgress?.((i + 1) / frames.length);
    }

    signal?.throwIfAborted();
    await output.finalize();
    signal?.throwIfAborted();
  } catch (error) {
    // Read before the cancel below, so a stop during it doesn't replace a real error.
    const aborted = signal?.aborted;

    bitmap?.close();

    if (output.state !== 'canceled' && output.state !== 'finalized') {
      await output.cancel();
    }

    throw aborted ? signal!.reason : error;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }

  return {
    // Set by finalize().
    data: output.target.buffer!,
    mimeType: format.mimeType,
    extension: format.fileExtension.replace(/^\./, ''),
    codec: chosen
  };
}
