import {
  Component,
  DestroyRef,
  HostBinding,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Title } from '@angular/platform-browser';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';

@Component({
  selector: 'lc-register-check-mailbox',
  imports: [TranslocoDirective, RouterLink, HlmButton],
  templateUrl: './register-check-mailbox.component.html',
  styleUrl: './register-check-mailbox.component.scss',
})
export class RegisterCheckMailboxComponent implements OnInit {
  @HostBinding('class.auth-view') authView: boolean = true;

  private title = inject(Title);
  private destroyRef = inject(DestroyRef);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);

  ngOnInit() {
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('registerCheckMailboxBrowserTitle'))} - ${instanceName}`,
        );
      });
  }
}
