import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { AppAlert } from '../../../models/app-alert';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { AppAlertsFormComponent } from './app-alerts-form.component';

describe('AppAlertsFormComponent', () => {
  let fixture: ComponentFixture<AppAlertsFormComponent>;
  let component: AppAlertsFormComponent;
  let createAlert: Mock;

  function errorTexts(): string[] {
    const errors = fixture.nativeElement.querySelectorAll(
      'small.lc-error',
    ) as NodeListOf<HTMLElement>;
    return Array.from(errors).map((error) => error.textContent.trim());
  }

  beforeEach(async () => {
    createAlert = vi.fn(() => of(new AppAlert()));
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'appAlerts.appAlertForm.endBeforeStart':
                'The end must be after the start.',
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}) } },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: AppAlertsService, useValue: { createAlert } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AppAlertsFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.appAlertForm.patchValue({
      message: 'Maintenance',
      startsDate: new Date(2026, 4, 10),
      startsTime: '12:00',
      endsDate: new Date(2026, 4, 17),
      endsTime: '12:00',
    });
  });

  it('saves an alert that ends after it starts', () => {
    expect(component.appAlertForm.valid).toBe(true);

    component.saveAppAlert();

    expect(createAlert).toHaveBeenCalledTimes(1);
  });

  it.each([
    { endsDate: new Date(2026, 4, 9), endsTime: '12:00' },
    { endsDate: new Date(2026, 4, 10), endsTime: '11:59' },
    { endsDate: new Date(2026, 4, 10), endsTime: '12:00' },
  ])('rejects an alert that does not end after its start (%o)', (endsAt) => {
    component.appAlertForm.patchValue(endsAt);
    fixture.detectChanges();

    expect(component.appAlertForm.hasError('endBeforeStart')).toBe(true);
    expect(errorTexts()).toContain('The end must be after the start.');

    component.saveAppAlert();

    expect(createAlert).not.toHaveBeenCalled();
  });

  it('leaves an invalid time to the time validator', () => {
    component.appAlertForm.patchValue({ endsTime: '99:99' });

    expect(component.appAlertForm.hasError('endBeforeStart')).toBe(false);
    expect(component.appAlertForm.get('endsTime').hasError('invalidTime')).toBe(
      true,
    );
  });
});
