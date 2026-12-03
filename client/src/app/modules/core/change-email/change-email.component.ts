import { Component, HostBinding, OnInit, inject, signal } from '@angular/core';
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

  ngOnInit(): void {
    this.store.select(selectInstanceName).subscribe((instanceName) => {
      this.title.setTitle(
        `${this.translocoService.translate(marker('changeEmailTabTitle'))} - ${instanceName}`,
      );
    });
    const newEmailHash = this.route.snapshot.params['hash'];
    const cancel = this.route.snapshot.data['cancelEmailChange'] === true;
    this.cancelMode.set(cancel);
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
