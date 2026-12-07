/**
 * Pixiv Comic's block shuffle: permutes the `blockSizeH` × `blockSizeV` blocks within each band of
 * rows, in the order a SHA-256 of `key + pageKey` seeds; columns past the last whole block stay put.
 * `reverse` undoes the shuffle, which is what decrypting a page needs. Rejects when a size isn't a
 * positive integer, or when `data.length` isn't `width * height * bytesPerElement`.
 */
export declare const ImageDecrypte: (
  data: ArrayLike<number>,
  bytesPerElement: number,
  width: number,
  height: number,
  blockSizeH: number,
  blockSizeV: number,
  key: string,
  pageKey: string,
  reverse: boolean
) => Promise<Uint8ClampedArray<ArrayBuffer>>;
