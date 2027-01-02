import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  ActivatedRoute,
  convertToParamMap,
} from '@angular/router';
import {
  TranslocoTestingModule,
  TranslocoDirective,
  TranslocoPipe,
} from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { File } from '../../../models/file';
import { Region } from '../../../models/region';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { InstanceSettingsService } from '../../../services/crud/instance-settings.service';
import { RegionService } from '../../../services/crud/region.service';
import { UploadService } from '../../../services/crud/upload.service';
import { RegionFormComponent } from './region-form.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

describe('RegionFormComponent', () => {
  let fixture: ComponentFixture<RegionFormComponent>;
  let component: RegionFormComponent;
  let updateRegion: Mock;

  const bgImage = Object.assign(new File(), { id: 'bg-image-id' });
  const regionImage = Object.assign(new File(), { id: 'region-image-id' });

  async function render(image: File | null) {
    const region = Object.assign(new Region(), { name: 'The region', image });
    updateRegion = vi.fn((item: Region) => of(item));
    // The form values are under test, not the editors and upload of the template.
    TestBed.overrideComponent(RegionFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        RegionFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: RegionService,
          useValue: { getRegion: () => of(region), updateRegion },
        },
        {
          provide: InstanceSettingsService,
          useValue: { getInstanceSettings: () => of({ bgImage }) },
        },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(RegionFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('does not store the instance background image as the region image', async () => {
    await render(null);
    expect(component.regionForm.get('image').value).toBeNull();

    component.saveRegion();

    expect(updateRegion).toHaveBeenCalledTimes(1);
    expect(updateRegion.mock.calls[0][0].image).toBeNull();
  });

  it('keeps the region image when the region has one', async () => {
    await render(regionImage);
    expect(component.regionForm.get('image').value).toBe(regionImage);

    component.saveRegion();

    expect(updateRegion.mock.calls[0][0].image).toBe(regionImage);
  });

  it('leaves the loading state when saving fails', async () => {
    await render(null);
    updateRegion.mockReturnValue(throwError(() => new Error('500')));

    component.saveRegion();

    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
  });
});

describe('RegionFormComponent rendered', () => {
  let fixture: ComponentFixture<RegionFormComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        RegionFormComponent,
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
            snapshot: {
              paramMap: convertToParamMap({}),
            },
          },
        },
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: RegionService, useValue: { getRegion: () => request() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(RegionFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(RegionFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('[hlmSkeleton]'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('form'),
    };
  }

  it('offers to try again when the region to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[1].next(
      Object.assign(new Region(), { name: 'The region', image: null }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.regionForm.enabled).toBe(true);
    expect(fixture.componentInstance.regionForm.get('name').value).toBe(
      'The region',
    );
  });
});
