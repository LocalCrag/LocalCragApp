import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Line } from '../../../models/line';
import { ObjectType } from '../../../models/object';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { RoutedCommentsComponent } from './routed-comments.component';

describe('RoutedCommentsComponent', () => {
  let fixture: ComponentFixture<RoutedCommentsComponent>;
  let component: RoutedCommentsComponent;
  let navigate: Mock;
  let getObject: Mock;
  let handleError: Mock;

  function render(target: Observable<unknown>) {
    const paramMap = convertToParamMap({ 'line-slug': 'line-1' });
    getObject = vi.fn(() => target);
    handleError = vi.fn();

    TestBed.configureTestingModule({
      imports: [RoutedCommentsComponent],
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
      set: { template: '{{ object()?.slug }}', imports: [] },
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

  it.each([404, 401])(
    'opens the not-found page without an error when the target request answers %i',
    (status) => {
      render(failure(status));

      expect(navigate).toHaveBeenCalledWith(['/not-found']);
      expect(component.object()).toBeNull();
      expect(handleError).not.toHaveBeenCalled();
    },
  );

  it('still reports other failures of the target request', () => {
    // Reading the failed target rethrows the error during change detection.
    expect(() => render(failure(500))).toThrow(/500/);

    expect(navigate).not.toHaveBeenCalled();
  });
});
