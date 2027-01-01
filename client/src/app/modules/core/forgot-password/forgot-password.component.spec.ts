import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { forgotPassword } from '../../../ngrx/actions/auth.actions';
import { selectForgotPasswordLoadingState } from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { LoadingState } from '../../../enums/loading-state';
import { ForgotPasswordComponent } from './forgot-password.component';

describe('ForgotPasswordComponent', () => {
  let component: ForgotPasswordComponent;
  let store: MockStore;
  let fixture: ComponentFixture<ForgotPasswordComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        ForgotPasswordComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectInstanceName, value: 'Test' },
            {
              selector: selectForgotPasswordLoadingState,
              value: LoadingState.DEFAULT,
            },
          ],
        }),
      ],
    });
    // Only the dispatched request is under test.
    TestBed.overrideComponent(ForgotPasswordComponent, {
      set: { template: '', imports: [] },
    });
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
    fixture = TestBed.createComponent(ForgotPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('trims and lower-cases the email before requesting the mail', () => {
    component.forgotPasswordForm.setValue({ email: ' Jane@Example.com ' });

    component.requestResetPasswordMail();

    expect(store.dispatch).toHaveBeenCalledWith(
      forgotPassword({ email: 'jane@example.com' }),
    );
  });

  it('stops setting the tab title once the page was left', () => {
    const title = TestBed.inject(Title);
    fixture.destroy();
    title.setTitle('Next page');

    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(title.getTitle()).toBe('Next page');
  });
});
