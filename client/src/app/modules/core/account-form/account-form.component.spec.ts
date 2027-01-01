import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { User } from '../../../models/user';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PasskeyService } from '../../../services/crud/passkey.service';
import { UsersService } from '../../../services/crud/users.service';
import { AccountFormComponent } from './account-form.component';

describe('AccountFormComponent', () => {
  const currentUser = {
    id: 'user-1',
    firstname: 'Ada',
    lastname: 'Lovelace',
    email: 'ada@example.org',
    avatar: null,
    hasPassword: true,
  } as unknown as User;

  async function setup() {
    const usersService = {
      updateAccount: vi.fn(() => of(currentUser)),
    };
    await TestBed.configureTestingModule({
      imports: [
        AccountFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectCurrentUser, value: currentUser },
            { selector: selectInstanceName, value: 'LocalCrag' },
          ],
        }),
        { provide: UsersService, useValue: usersService },
        { provide: PasskeyService, useValue: {} },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();

    // The template is not rendered: the form logic under test lives in the
    // component class.
    const component =
      TestBed.createComponent(AccountFormComponent).componentInstance;
    component.ngOnInit();
    return { component, usersService };
  }

  it('saves after the email was changed and typed back to the current one', async () => {
    const { component, usersService } = await setup();
    const email = component.accountForm.get('emails.email');
    const emailConfirm = component.accountForm.get('emails.emailConfirm');

    email.setValue('ada@example.orgx');
    expect(emailConfirm.value).toBe('');

    // Back at the account address the confirm field is hidden again, so it
    // must not keep the form invalid.
    email.setValue(currentUser.email);
    expect(component.emailIsChanging()).toBe(false);
    expect(component.accountForm.valid).toBe(true);

    await component.save();
    expect(usersService.updateAccount).toHaveBeenCalledTimes(1);
  });

  it('asks for the confirmation again when the email is changed a second time', async () => {
    const { component } = await setup();
    const email = component.accountForm.get('emails.email');
    const emailConfirm = component.accountForm.get('emails.emailConfirm');

    email.setValue('ada@example.orgx');
    email.setValue(currentUser.email);
    email.setValue('new@example.org');

    expect(emailConfirm.value).toBe('');
    expect(component.accountForm.valid).toBe(false);

    // Typing on does not clear what was entered into the confirm field.
    emailConfirm.setValue('new@example.org');
    email.setValue('new@example.com');
    expect(emailConfirm.value).toBe('new@example.org');
  });
});
