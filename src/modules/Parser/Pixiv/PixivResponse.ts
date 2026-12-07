/** The envelope around every `www.pixiv.net/ajax/*` response. */
export type PixivResponse<Body> =
  | { error: false; message: string; body: Body }
  /** `body` is usually `[]`. */
  | { error: true; message: string; body: unknown };
