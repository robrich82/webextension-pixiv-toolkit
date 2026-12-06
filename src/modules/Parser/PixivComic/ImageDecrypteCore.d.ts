/**
 * Pixiv Comic's block shuffle: rearranges `data`'s `blockSizeH` × `blockSizeV` blocks, row by row, in
 * the order a SHA-256 of `key + pageKey` seeds. `reverse` undoes the shuffle, which is what
 * decrypting a page needs. Rejects when a size isn't a positive integer.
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
