import { parseServerUtcDate } from '../utility/parse-server-utc-date';

/** Browser value the server stores for the Android app's WebView. */
export const APP_BROWSER = 'app';

/** A browser or device that is logged in to the current account. */
export class AccountSession {
  id: string;
  browser: string | null;
  operatingSystem: string | null;
  createdAt: Date | null;
  lastUsedAt: Date | null;
  current: boolean;

  public static deserialize(payload: any): AccountSession {
    const session = new AccountSession();
    session.id = payload.id;
    session.browser = payload.browser ?? null;
    session.operatingSystem = payload.operatingSystem ?? null;
    session.createdAt = parseServerUtcDate(payload.createdAt);
    session.lastUsedAt = parseServerUtcDate(payload.lastUsedAt);
    session.current = payload.current === true;
    return session;
  }
}
