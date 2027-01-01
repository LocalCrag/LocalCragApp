import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { AccountSettings } from '../../../models/account-settings';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { AccountService } from '../../../services/crud/account.service';
import { AccountSettingsFormComponent } from './account-settings-form.component';

describe('AccountSettingsFormComponent', () => {
  it('enables the save button again when saving fails', () => {
    TestBed.configureTestingModule({
      imports: [AccountSettingsFormComponent],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment: null } } },
        {
          provide: AccountService,
          useValue: {
            getAccountSettings: () => of(new AccountSettings()),
            updateAccountSettings: () =>
              throwError(() => new Error('server error')),
          },
        },
      ],
    });
    // Only the loading state is under test.
    TestBed.overrideComponent(AccountSettingsFormComponent, {
      set: { template: '', imports: [] },
    });
    const component = TestBed.createComponent(
      AccountSettingsFormComponent,
    ).componentInstance;
    component.ngOnInit();

    component.saveAccountSettings();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
  });
});
