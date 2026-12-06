/** The envelope around every `www.pixiv.net/ajax/*` response. */
export interface PixivResponse<Body> {
  error: boolean;
  message: string;
  body: Body;
}
