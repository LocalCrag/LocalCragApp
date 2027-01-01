import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { LCObject, ObjectType } from '../../../models/object';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { CommentsComponent } from '../comments/comments.component';

/**
 * Resolves the comments target from route data/params and renders lc-comments.
 */
@Component({
  selector: 'lc-routed-comments',
  imports: [CommentsComponent],
  template: `
    @if (object(); as object) {
      <lc-comments [object]="object"></lc-comments>
    }
  `,
})
export class RoutedCommentsComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private objectUtilsService = inject(ObjectUtilsService);

  public readonly object = toSignal(this.commentsTarget(), {
    initialValue: null as LCObject | null,
  });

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
            return this.objectUtilsService
              .getObject(objectType, objectSlug)
              .pipe(
                // A deleted, mistyped or hidden secret target is an expected
                // answer, so it opens the not-found page instead of an
                // unhandled error.
                catchError((e) => {
                  if (e.status === 404 || e.status === 401) {
                    this.router.navigate(['/not-found']);
                    return EMPTY;
                  }
                  return throwError(() => e);
                }),
              );
          }),
        );
      }),
    );
  }
}
