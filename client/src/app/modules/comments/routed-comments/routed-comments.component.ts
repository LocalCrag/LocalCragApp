import { Component, ErrorHandler, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, EMPTY } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { LCObject, ObjectType } from '../../../models/object';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { CommentsComponent } from '../comments/comments.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Resolves the comments target from route data/params and renders lc-comments.
 */
@Component({
  selector: 'lc-routed-comments',
  imports: [CommentsComponent, LoadErrorComponent],
  templateUrl: './routed-comments.component.html',
})
export class RoutedCommentsComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private objectUtilsService = inject(ObjectUtilsService);
  private errorHandler = inject(ErrorHandler);
  /** Emits to resolve the target again after a failed load. */
  private reload$ = new BehaviorSubject<void>(undefined);

  /** The comments target could not be loaded. */
  public readonly loadFailed = signal(false);

  public readonly object = toSignal(
    this.reload$.pipe(switchMap(() => this.commentsTarget())),
    { initialValue: null as LCObject | null },
  );

  /** Asks for the comments target again. */
  retry(): void {
    this.reload$.next();
  }

  private commentsTarget() {
    return this.route.data.pipe(
      switchMap((data) => {
        const objectType = data['objectType'] as ObjectType;
        const paramSource =
          objectType === ObjectType.Post
            ? this.route
            : this.route.parent!.parent!;
        return paramSource.paramMap.pipe(
          switchMap((params) => {
            let objectSlug = '';
            switch (objectType) {
              case ObjectType.Crag:
                objectSlug = params.get('crag-slug') ?? '';
                break;
              case ObjectType.Sector:
                objectSlug = params.get('sector-slug') ?? '';
                break;
              case ObjectType.Area:
                objectSlug = params.get('area-slug') ?? '';
                break;
              case ObjectType.Line:
                objectSlug = params.get('line-slug') ?? '';
                break;
              case ObjectType.Region:
                // Region has no slug in the route.
                objectSlug = '';
                break;
              case ObjectType.User:
                objectSlug = params.get('user-slug') ?? '';
                break;
              case ObjectType.Post:
                objectSlug = params.get('post-slug') ?? '';
                break;
            }
            this.loadFailed.set(false);
            return this.objectUtilsService
              .getObject(objectType, objectSlug)
              .pipe(
                // A deleted, mistyped or hidden secret target is an expected
                // answer, so it opens the not-found page instead of an
                // unhandled error.
                catchError((e) => {
                  if (e.status === 404) {
                    this.router.navigate(['/not-found']);
                    return EMPTY;
                  }
                  this.loadFailed.set(true);
                  // An ended session (401) is handled by the login flow.
                  // Other failures are still reported, but not rethrown:
                  // the stream must stay alive for the retry.
                  if (e.status !== 401) {
                    this.errorHandler.handleError(e);
                  }
                  return EMPTY;
                }),
              );
          }),
        );
      }),
    );
  }
}
