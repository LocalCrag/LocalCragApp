import { Injectable } from '@angular/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

/**
 * Reads a cookie by name from document.cookie.
 */
function getCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const encodedName = encodeURIComponent(name);
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [rawKey, ...rawValue] = part.trim().split('=');
    if (rawKey === encodedName || rawKey === name) {
      return decodeURIComponent(rawValue.join('='));
    }
  }
  return null;
}

/**
 * Origin of the page, used to resolve relative request URLs.
 */
function pageOrigin(): string | null {
  if (typeof location === 'undefined') {
    return null;
  }
  return location.origin;
}

/**
 * True when the request goes to the API origin.
 * environment.apiHost is empty when the API is served from the page origin.
 */
export function isApiRequest(
  url: string,
  apiHost = environment.apiHost,
): boolean {
  const base = pageOrigin() ?? undefined;
  try {
    const target = new URL(url, base);
    const api = new URL(apiHost || base || '', base);
    return target.origin === api.origin;
  } catch {
    return false;
  }
}

/**
 * Http interceptor that sends cookies (withCredentials) and CSRF tokens
 * for cookie-based session auth. Requests to other hosts, such as uploads
 * to object storage, get neither.
 */
@Injectable()
export class CredentialsInterceptor implements HttpInterceptor {
  /**
   * Intercepts http requests to the API: sends credentials; for mutating methods
   * also sets X-CSRF-Token from the lc_csrf cookie when present. Other requests
   * pass through unchanged.
   *
   * @param request request to intercept.
   * @param next Http handler for the request.
   * @return Returns an Observable that resolves to an http event.
   */
  intercept(
    request: HttpRequest<any>,
    next: HttpHandler,
  ): Observable<HttpEvent<any>> {
    if (!isApiRequest(request.url)) {
      return next.handle(request);
    }
    const method = request.method.toUpperCase();
    const needsCsrf =
      method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
    const csrfToken = needsCsrf ? getCookie('lc_csrf') : null;

    request = request.clone({
      withCredentials: true,
      ...(csrfToken
        ? {
            setHeaders: {
              'X-CSRF-Token': csrfToken,
            },
          }
        : {}),
    });

    return next.handle(request);
  }
}
