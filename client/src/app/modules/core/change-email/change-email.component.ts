import {
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { UsersService } from '../../../services/crud/users.service';
import { Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { cleanupCredentials } from '../../../ngrx/actions/auth.actions';
import { takeOneTimeToken } from '../../../utility/one-time-token-url';

@Component({
  selector: 'lc-change-email',
  imports: [HlmAlert, HlmButton, HlmSpinner, RouterLink, TranslocoDirective],
  templateUrl: './change-email.component.html',
  styleUrl: './change-email.component.scss',
})
export class ChangeEmailComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  public readonly loading = signal(true);
  public readonly error = signal(false);
  public readonly cancelMode = signal(false);

  private usersService = inject(UsersService);
  private route = inject(ActivatedRoute);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private title = inject(Title);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('changeEmailTabTitle'))} - ${instanceName}`,
        );
      });
    const cancel = this.route.snapshot.data['cancelEmailChange'] === true;
    this.cancelMode.set(cancel);
    // main.ts takes the id out of the mail link before the app starts, so it is not in the route.
    const newEmailHash = takeOneTimeToken(
      cancel ? 'change-email/cancel' : 'change-email',
    );
    if (!newEmailHash) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    const request = cancel
      ? this.usersService.cancelEmailChange(newEmailHash)
      : this.usersService.changeEmail(newEmailHash);
    request.subscribe({
      next: () => {
        if (!cancel) {
          this.store.dispatch(cleanupCredentials({ navigateToLogin: false }));
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set(true);
      },
    });
  }
}
