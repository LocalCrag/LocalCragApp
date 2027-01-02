import { ApplicationInitStatus, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { InstanceSettings } from '../../../models/instance-settings';
import { PageTitleService } from '../../../services/core/page-title.service';
import { InstanceSettingsService } from '../../../services/crud/instance-settings.service';
import { UploadService } from '../../../services/crud/upload.service';
import { InstanceSettingsFormComponent } from './instance-settings-form.component';

describe('InstanceSettingsFormComponent: first load', () => {
  const settings = InstanceSettings.deserialize({
    instanceName: 'Instance',
    copyrightOwner: 'Owner',
    mailGreeting: 'Greeting',
    landingPage: 'topo',
    defaultStartingPosition: 'stand',
    timezone: 'Europe/Berlin',
    mapBaseLayers: [],
    mapOverlays: [],
  });

  beforeEach(() => {
    // The test browser has none, and controls of the form observe their size.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(
    getInstanceSettings: () => Observable<InstanceSettings>,
  ) {
    const service = {
      getInstanceSettings: vi.fn(getInstanceSettings),
      patchInstanceSettings: vi.fn(),
    };
    const errorHandler = { handleError: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        InstanceSettingsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: {}, auth: {}, device: {} },
        }),
        { provide: InstanceSettingsService, useValue: service },
        { provide: UploadService, useValue: {} },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ErrorHandler, useValue: errorHandler },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(InstanceSettingsFormComponent);
    fixture.detectChanges();
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    return { fixture, service, errorHandler, router, query };
  }

  it('offers to load again when the settings could not be loaded', async () => {
    const serverError = { status: 500 };
    let fail = true;
    const { fixture, service, errorHandler, router, query } = await render(
      () => (fail ? throwError(() => serverError) : of(settings)),
    );

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Not the form with all its controls disabled.
    expect(query('form')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(errorHandler.handleError).toHaveBeenCalledWith(serverError);

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(service.getInstanceSettings).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('form')).not.toBeNull();
    expect(fixture.componentInstance.instanceSettingsForm.enabled).toBe(true);
    expect(
      fixture.componentInstance.instanceSettingsForm.get('general.instanceName')
        .value,
    ).toBe('Instance');
    // Rendering the form raised no further error.
    expect(errorHandler.handleError).toHaveBeenCalledTimes(1);
  });

  it('does not report an ended session as an error', async () => {
    const { errorHandler, router, query } = await render(() =>
      throwError(() => ({ status: 401 })),
    );

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(errorHandler.handleError).not.toHaveBeenCalled();
  });

  it('still goes to the not-found page on a 404', async () => {
    const { errorHandler, router, query } = await render(() =>
      throwError(() => ({ status: 404 })),
    );

    expect(router.navigate).toHaveBeenCalledWith(['/not-found']);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(errorHandler.handleError).not.toHaveBeenCalled();
  });
});
