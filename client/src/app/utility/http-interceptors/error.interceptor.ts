import { Injectable, inject } from '@angular/core';
import {
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { ErrorHandlerService } from '../../services/core/error-handler.service';
import { CONNECTIVITY_PROBE } from '../http-context/connectivity-probe.context';
import { SKIP_UNAUTHORIZED_HANDLING } from '../http-context/skip-unauthorized-handling.context';

/**
 * Http interceptor for connectivity-aware error handling.
 *
 * Shows the offline banner on network HTTP failures and clears it on successful
 * responses (stronger “back online” signal than `window.online` alone).
 * See OfflineAlertComponent for why we key off requests rather than window events.
 *
 * Also reports 401 responses, so an ended session is noticed while the app is open.
 */
@Injectable()
export class ErrorHandlerInterceptor implements HttpInterceptor {
  private errorHandler = inject(ErrorHandlerService);

  /**
   * Intercepts http events: shows offline alert on network failures, clears it on success.
   *
   * @param request Request that is intercepted.
   * @param next Http handler for handling the error.
   * @return Returns an observable that resolves to a http event.
   */
  intercept(
    request: HttpRequest<any>,
    next: HttpHandler,
  ): Observable<HttpEvent<any>> {
    const isProbe = request.context.get(CONNECTIVITY_PROBE);
    const skipUnauthorizedHandling = request.context.get(
      SKIP_UNAUTHORIZED_HANDLING,
    );
    return next.handle(request).pipe(
      tap({
        next: (event) => {
          if (event.type === HttpEventType.Response) {
            this.errorHandler.handleHttpSuccess();
          }
        },
        error: (err: any) => {
          if (err instanceof HttpErrorResponse && !isProbe) {
            this.errorHandler.handleHttpError(err);
            if (!skipUnauthorizedHandling) {
              this.errorHandler.handleUnauthorized(err);
            }
          }
        },
      }),
    );
  }
}
