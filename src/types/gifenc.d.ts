/** The part of gifenc the GIF encoder uses; it ships no types. */
declare module 'gifenc' {
  type Color = number[];
  type ColorFormat = 'rgb565' | 'rgb444' | 'rgba4444';

  interface FrameOptions {
    /** Required on the first frame. */
    palette?: Color[] | null;
    /** Milliseconds, rounded to 10. */
    delay?: number;
    /** With `auto: false`, whether to write the screen size, the global palette and the loop extension. */
    first?: boolean;
    /** -1 plays once, 0 forever, and more that many times again. */
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
    /** The GIF disposal method; -1 lets gifenc pick. */
    dispose?: number;
  }

  interface Encoder {
    writeHeader(): void;
    writeFrame(index: Uint8Array, width: number, height: number, options?: FrameOptions): void;
    /** A copy of what's written so far. */
    bytes(): Uint8Array<ArrayBuffer>;
  }

  export function GIFEncoder(options?: { auto?: boolean; initialCapacity?: number }): Encoder;
  /** Reads the whole of rgba.buffer, ignoring a view's offset and length, as applyPalette does. */
  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: { format?: ColorFormat }
  ): Color[];
  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: Color[],
    format?: ColorFormat
  ): Uint8Array<ArrayBuffer>;
}
