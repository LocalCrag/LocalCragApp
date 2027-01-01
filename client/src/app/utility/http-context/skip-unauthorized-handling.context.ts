import { HttpContextToken } from '@angular/common/http';

/**
 * Marks a request whose 401 response must not trigger the "has the session ended?"
 * check. Set on the session lookup itself (`GET /api/me`), which answers 401 for
 * every logged-out visitor and is the request the check is made of.
 */
export const SKIP_UNAUTHORIZED_HANDLING = new HttpContextToken<boolean>(
  () => false,
);
