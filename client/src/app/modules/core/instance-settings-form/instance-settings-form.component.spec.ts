import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { InstanceSettings } from '../../../models/instance-settings';
import { PageTitleService } from '../../../services/core/page-title.service';
import { InstanceSettingsService } from '../../../services/crud/instance-settings.service';
import { UploadService } from '../../../services/crud/upload.service';
import { InstanceSettingsFormComponent } from './instance-settings-form.component';

describe('InstanceSettingsFormComponent', () => {
  let fixture: ComponentFixture<InstanceSettingsFormComponent>;
  let component: InstanceSettingsFormComponent;
  let service: { getInstanceSettings: Mock; patchInstanceSettings: Mock };

  function settings(values: Record<string, unknown> = {}): InstanceSettings {
    return InstanceSettings.deserialize({
      instanceName: 'Instance',
      copyrightOwner: 'Owner',
      mailGreeting: 'Greeting',
      landingPage: 'topo',
      defaultStartingPosition: 'stand',
      timezone: 'Europe/Berlin',
      matomoSiteId: '1',
      mapBaseLayers: [],
      mapOverlays: [],
      ...values,
    });
  }

  beforeEach(async () => {
    service = {
      getInstanceSettings: vi.fn(() => of(settings())),
      patchInstanceSettings: vi.fn(() =>
        of(settings({ instanceName: 'Saved name' })),
      ),
    };
    // The save logic is under test, not the tab components of the template.
    TestBed.overrideComponent(InstanceSettingsFormComponent, {
      set: { template: '', imports: [] },
    });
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
        provideMockStore({}),
        { provide: InstanceSettingsService, useValue: service },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: vi.fn(() => of(null)) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(InstanceSettingsFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('keeps unsaved edits of the other tabs when one tab is saved', () => {
    const form = component.instanceSettingsForm;
    form.get('general.instanceName').setValue('Edited name');
    form.get('analytics.matomoSiteId').setValue('42');
    (component.mapsGroup().get('mapBaseLayers') as FormArray).push(
      component['fb'].group({ name: ['Unsaved base layer'] }),
    );

    component.saveTab('general');

    expect(service.patchInstanceSettings).toHaveBeenCalledTimes(1);
    // The saved tab shows what the server returned.
    expect(form.get('general.instanceName').value).toBe('Saved name');
    // The other tabs keep what the user typed.
    expect(form.get('analytics.matomoSiteId').value).toBe('42');
    expect(
      (component.mapsGroup().get('mapBaseLayers') as FormArray).length,
    ).toBe(1);
  });

  it('reloads the maps tab from the server answer after saving it', () => {
    service.patchInstanceSettings.mockReturnValue(
      of(
        settings({
          mapOverlays: [
            {
              id: 'overlay',
              name: 'Saved overlay',
              url: 'https://example.com/tiles.json',
            },
          ],
        }),
      ),
    );
    const form = component.instanceSettingsForm;
    form.get('general.instanceName').setValue('Edited name');

    component.saveTab('maps');

    const overlays = component.mapsGroup().get('mapOverlays') as FormArray;
    expect(overlays.length).toBe(1);
    expect(overlays.at(0).get('name').value).toBe('Saved overlay');
    expect(form.get('general.instanceName').value).toBe('Edited name');
  });

  it.each(['CONDICASTER_API_KEY_INVALID', 'CONDICASTER_API_KEY_UNAVAILABLE'])(
    'shows no unknown error toast when saving fails with %s',
    (message) => {
      // The error handler service already shows the toast of these errors.
      service.patchInstanceSettings.mockReturnValue(
        throwError(() => ({ error: { message } })),
      );
      const dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch');

      component.saveTab('general');

      expect(dispatch).not.toHaveBeenCalledWith(
        toastNotification('UNKNOWN_ERROR'),
      );
    },
  );

  it('shows the unknown error toast when saving fails without a known error', () => {
    service.patchInstanceSettings.mockReturnValue(
      throwError(() => ({ error: { message: 'SOMETHING_ELSE' } })),
    );
    const dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch');

    component.saveTab('general');

    expect(dispatch).toHaveBeenCalledWith(toastNotification('UNKNOWN_ERROR'));
  });
});
