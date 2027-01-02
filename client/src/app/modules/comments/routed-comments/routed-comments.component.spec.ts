import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Line } from '../../../models/line';
import { ObjectType } from '../../../models/object';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { RoutedCommentsComponent } from './routed-comments.component';

describe('RoutedCommentsComponent', () => {
  let fixture: ComponentFixture<RoutedCommentsComponent>;
  let component: RoutedCommentsComponent;
  let navigate: Mock;
  let getObject: Mock;
  let handleError: Mock;

  function render(target: Observable<unknown>, realTemplate = false) {
    const paramMap = convertToParamMap({ 'line-slug': 'line-1' });
    getObject = vi.fn(() => target);
    handleError = vi.fn();

    TestBed.configureTestingModule({
      imports: [
        RoutedCommentsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ objectType: ObjectType.Line }),
            parent: { parent: { paramMap: of(paramMap) } },
          },
        },
        { provide: ObjectUtilsService, useValue: { getObject } },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    // The comments list is not under test; only how its target is resolved.
    // The replacement still reads the target like the real template does.
    TestBed.overrideComponent(RoutedCommentsComponent, {
      set: realTemplate
        ? { imports: [LoadErrorComponent], schemas: [NO_ERRORS_SCHEMA] }
        : { template: '{{ object()?.slug }}', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(RoutedCommentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function failure(status: number) {
    return throwError(
      () => new HttpErrorResponse({ status, url: '/api/lines/line-1' }),
    );
  }

  it('resolves the comments target from the route', () => {
    const line = Object.assign(new Line(), { id: 'line-1', slug: 'line-1' });

    render(of(line));

    expect(getObject).toHaveBeenCalledWith(ObjectType.Line, 'line-1');
    expect(component.object()).toBe(line);
    expect(navigate).not.toHaveBeenCalled();
    expect(handleError).not.toHaveBeenCalled();
  });

  it('opens the not-found page without an error when the target does not exist', () => {
    render(failure(404));

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(component.object()).toBeNull();
    expect(component.loadFailed()).toBe(false);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('does not open the not-found page and reports no error when the session ended', () => {
    render(failure(401));

    expect(navigate).not.toHaveBeenCalled();
    expect(component.loadFailed()).toBe(true);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('still reports other failures of the target request', () => {
    render(failure(500));

    expect(navigate).not.toHaveBeenCalled();
    expect(component.loadFailed()).toBe(true);
    expect(handleError).toHaveBeenCalledTimes(1);
  });

  it('offers to try again when the target cannot be loaded', () => {
    const line = Object.assign(new Line(), { id: 'line-1', slug: 'line-1' });
    const answers = [failure(500), of(line)];

    render(
      new Observable((subscriber) => answers.shift().subscribe(subscriber)),
      true,
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[data-cy="load-error"]')).not.toBeNull();
    expect(element.querySelector('lc-comments')).toBeNull();

    element
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    fixture.detectChanges();

    expect(getObject).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-cy="load-error"]')).toBeNull();
    expect(element.querySelector('lc-comments')).not.toBeNull();
  });
});
