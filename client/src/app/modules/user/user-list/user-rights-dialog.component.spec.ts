import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { UserPromotionTargets } from '../../../enums/user-promotion-targets';
import { UsersService } from '../../../services/crud/users.service';
import {
  UserRightsDialogComponent,
  UserRightsDialogData,
} from './user-rights-dialog.component';

describe('UserRightsDialogComponent', () => {
  async function render(data: Partial<UserRightsDialogData>) {
    const usersService = {
      promoteUser: vi.fn(() => of({})),
      setSuggestionsEnabled: vi.fn(() => of({})),
    };
    const dialogRef = { close: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        UserRightsDialogComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({ initialState: {} }),
        { provide: UsersService, useValue: usersService },
        { provide: BrnDialogRef, useValue: dialogRef },
        {
          provide: DIALOG_DATA,
          useValue: {
            userId: 'user-1',
            role: UserPromotionTargets.USER,
            suggestionsEnabled: true,
            canChangeRole: true,
            ...data,
          },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(UserRightsDialogComponent);
    return { component: fixture.componentInstance, usersService, dialogRef };
  }

  it('lets an admin change the role', async () => {
    const { component, usersService } = await render({ canChangeRole: true });

    component.selectedRole = UserPromotionTargets.MEMBER;
    component.save();

    expect(usersService.promoteUser).toHaveBeenCalledWith(
      'user-1',
      UserPromotionTargets.MEMBER,
    );
  });

  it('never changes the role for a moderator', async () => {
    const { component, usersService, dialogRef } = await render({
      canChangeRole: false,
    });

    component.selectedRole = UserPromotionTargets.MEMBER;
    component.save();

    expect(usersService.promoteUser).not.toHaveBeenCalled();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });

  it('still lets a moderator change the suggestion right', async () => {
    const { component, usersService } = await render({ canChangeRole: false });

    component.suggestionsEnabled = false;
    component.save();

    expect(usersService.promoteUser).not.toHaveBeenCalled();
    expect(usersService.setSuggestionsEnabled).toHaveBeenCalledWith(
      'user-1',
      false,
    );
  });
});
