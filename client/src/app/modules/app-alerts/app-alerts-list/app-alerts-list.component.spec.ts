import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { AppAlert } from '../../../models/app-alert';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { AppAlertsListComponent } from './app-alerts-list.component';

describe('AppAlertsListComponent', () => {
  let fixture: ComponentFixture<AppAlertsListComponent>;
  let component: AppAlertsListComponent;

  async function render(items: Observable<AppAlert[]>) {
    // The loading logic is under test, not the rows of the template.
    TestBed.overrideComponent(AppAlertsListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        { provide: AppAlertsService, useValue: { getAllAlerts: () => items } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AppAlertsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the loaded alerts', async () => {
    const item = new AppAlert();

    await render(of([item]));

    expect(component.alerts()).toEqual([item]);
    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the alerts cannot be loaded', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('stops setting the browser title once it is destroyed', async () => {
    await render(of([]));
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});
