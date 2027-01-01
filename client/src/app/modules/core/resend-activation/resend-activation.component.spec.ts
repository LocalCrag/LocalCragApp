import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { AuthCrudService } from '../../../services/crud/auth-crud.service';
import { ResendActivationComponent } from './resend-activation.component';

describe('ResendActivationComponent', () => {
  let component: ResendActivationComponent;
  let resendActivation: Mock;
  let navigate: Mock;

  beforeEach(() => {
    resendActivation = vi.fn(() => of(null));
    navigate = vi.fn();
    TestBed.configureTestingModule({
      imports: [
        ResendActivationComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Test' }],
        }),
        { provide: AuthCrudService, useValue: { resendActivation } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    // Only the request that is sent is under test.
    TestBed.overrideComponent(ResendActivationComponent, {
      set: { template: '', imports: [] },
    });
    const fixture = TestBed.createComponent(ResendActivationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('trims and lower-cases the email before requesting the mail', () => {
    component.resendForm.setValue({ email: ' Jane@Example.com ' });

    component.requestActivationMail();

    expect(resendActivation).toHaveBeenCalledWith('jane@example.com');
    expect(navigate).toHaveBeenCalledWith(['/register-check-mailbox']);
  });
});
