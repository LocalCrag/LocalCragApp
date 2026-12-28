import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Store } from '@ngrx/store';
import { of, switchMap } from 'rxjs';
import { UserPromotionTargets } from '../../../enums/user-promotion-targets';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { UsersService } from '../../../services/crud/users.service';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';

export interface UserRightsDialogData {
  userId: string;
  role: UserPromotionTargets;
  suggestionsEnabled: boolean;
  // Only admins change roles. Moderators may still change the suggestion right.
  canChangeRole: boolean;
}

export function userPromotionTarget(user: User): UserPromotionTargets {
  if (user.admin) {
    return UserPromotionTargets.ADMIN;
  }
  if (user.moderator) {
    return UserPromotionTargets.MODERATOR;
  }
  if (user.member) {
    return UserPromotionTargets.MEMBER;
  }
  return UserPromotionTargets.USER;
}

@Component({
  selector: 'lc-user-rights-dialog',
  imports: [
    LoadingButtonComponent,
    FormsModule,
    TranslocoDirective,
    HlmButton,
    ...HlmSelectImports,
    HlmCheckbox,
    OutdoorModeDirective,
  ],
  templateUrl: './user-rights-dialog.component.html',
  styleUrl: './user-rights-dialog.component.scss',
})
export class UserRightsDialogComponent {
  private context = injectBrnDialogContext<Record<string, any>>();
  private ref = inject(BrnDialogRef);
  private usersService = inject(UsersService);
  private translocoService = inject(TranslocoService);
  private store = inject(Store);

  private readonly data = this.context as UserRightsDialogData;
  selectedRole = this.data.role;
  suggestionsEnabled = this.data.suggestionsEnabled;
  readonly canChangeRole = this.data.canChangeRole;
  readonly saving = signal(false);
  roleOptions = [
    UserPromotionTargets.USER,
    UserPromotionTargets.MEMBER,
    UserPromotionTargets.MODERATOR,
    UserPromotionTargets.ADMIN,
  ].map((value) => ({
    value,
    label: this.translocoService.translate(this.roleLabel(value)),
  }));

  roleOptionLabel = (value: UserPromotionTargets | null): string =>
    this.roleOptions.find((option) => option.value === value)?.label ?? '';

  get showSuggestionRight(): boolean {
    return (
      this.selectedRole === UserPromotionTargets.USER ||
      this.selectedRole === UserPromotionTargets.MEMBER
    );
  }

  get selectedRoleLabel(): string {
    return (
      this.roleOptions.find((option) => option.value === this.selectedRole)
        ?.label ?? ''
    );
  }

  get roleHint(): string {
    return this.translocoService.translate(this.roleHintKey(this.selectedRole));
  }

  close(): void {
    this.ref.close(false);
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    const roleChanged =
      this.canChangeRole && this.selectedRole !== this.data.role;
    const persistSuggestions =
      this.showSuggestionRight &&
      (roleChanged || this.suggestionsEnabled !== this.data.suggestionsEnabled);
    if (!roleChanged && !persistSuggestions) {
      this.ref.close(false);
      return;
    }
    const role$ = roleChanged
      ? this.usersService.promoteUser(this.data.userId, this.selectedRole)
      : of(null);
    const save$ = persistSuggestions
      ? role$.pipe(
          switchMap(() =>
            this.usersService.setSuggestionsEnabled(
              this.data.userId,
              this.suggestionsEnabled,
            ),
          ),
        )
      : role$;
    this.saving.set(true);
    save$.subscribe({
      next: () => {
        this.store.dispatch(
          toastNotification(
            roleChanged ? 'USER_PROMOTED' : 'PERMISSIONS_UPDATED',
          ),
        );
        this.ref.close(true);
      },
      error: () => {
        this.saving.set(false);
        this.store.dispatch(toastNotification('UNKNOWN_ERROR'));
      },
    });
  }

  private roleLabel(role: UserPromotionTargets): string {
    switch (role) {
      case UserPromotionTargets.MEMBER:
        return marker('users.rightsDialog.roleMember');
      case UserPromotionTargets.MODERATOR:
        return marker('users.rightsDialog.roleModerator');
      case UserPromotionTargets.ADMIN:
        return marker('users.rightsDialog.roleAdmin');
      default:
        return marker('users.rightsDialog.roleUser');
    }
  }

  private roleHintKey(role: UserPromotionTargets): string {
    switch (role) {
      case UserPromotionTargets.MEMBER:
        return marker('users.rightsDialog.roleMemberHint');
      case UserPromotionTargets.MODERATOR:
        return marker('users.rightsDialog.roleModeratorHint');
      case UserPromotionTargets.ADMIN:
        return marker('users.rightsDialog.roleAdminHint');
      default:
        return marker('users.rightsDialog.roleUserHint');
    }
  }
}
