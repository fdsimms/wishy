/** An error whose message is written for the person using the app and is shown as it is. */
export class HttpError extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 429 | 502;
  constructor(status: HttpError["status"], message: string) {
    super(message);
    this.status = status;
  }
}
