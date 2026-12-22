/** The types the encoders, their worker pool and their workers share. */

/** One frame of a ugoira. */
export interface EncodeFrame {
  /** A JPEG or a PNG, the same size as the work's other frames. */
  image: Blob;
  /** Milliseconds. */
  delay: number;
}

/** What every encoder takes. */
export interface EncodeOptions {
  frames: EncodeFrame[];
  /** Called with the share of frames encoded, 0 to 1. */
  onProgress?: (progress: number) => void;
  /** Cancels the encoding, which then rejects. */
  signal?: AbortSignal;
}

/** What every encoder answers. */
export interface EncodedFile<Data = ArrayBuffer | Uint8Array<ArrayBuffer>> {
  data: Data;
  mimeType: string;
  /** Without the dot. */
  extension: string;
}

export interface Size {
  width: number;
  height: number;
}

/** A rectangle of a frame, in pixels from its top left. */
export interface Area extends Size {
  x: number;
  y: number;
}

/** RGBA, 4 bytes a pixel, starting on a multiple of 4 bytes in its buffer. */
export type Pixels = Uint8Array | Uint8ClampedArray;

/** A PNG chunk that says how to read the colours. */
export interface ColorChunk {
  type: 'cHRM' | 'gAMA' | 'iCCP' | 'sRGB' | 'cICP';
  data: Uint8Array;
}

/** What gif.ts sends gif.worker.ts for each frame. */
export interface GifJob {
  index: number;
  image: Blob;
  /** Milliseconds, from gifDelays(). */
  delay: number;
  /** The first frame also writes the GIF's header. */
  first: boolean;
}

/** What gif.worker.ts answers: the frame's GIF chunk. */
export type GifResult = Uint8Array<ArrayBuffer>;

/** What apng.ts sends apng.worker.ts for each frame. */
export interface ApngJob {
  index: number;
  image: Blob;
  /** The frame before; null for the first. */
  previous: Blob | null;
  /** Whether the APNG has alpha. */
  alpha: boolean;
  /** Keep a PNG's colours as stored, rather than converted to sRGB. */
  exact: boolean;
}

/** The area of a frame that changed, filtered and compressed as PNG image data. */
export interface ApngFrame extends Area {
  data: Uint8Array<ArrayBuffer>;
}

/** What apng.worker.ts answers: the encoded frame and the size of the whole one. */
export interface ApngResult extends ApngFrame {
  frameWidth: number;
  frameHeight: number;
}

/** A worker's answer to a job: the frame's result, or why it has none. An error has no index when the job was empty. */
export type WorkerAnswer<Result> =
  | { index: number; result: Result; error?: undefined }
  | { index?: number; error: string };
