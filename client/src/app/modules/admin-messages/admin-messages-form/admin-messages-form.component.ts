import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Component,
  OnInit,
  ViewChild,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { catchError } from 'rxjs/operators';
import { EMPTY, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AdminMessage } from '../../../models/admin-message';
import { AdminMessagesService } from '../../../services/crud/admin-messages.service';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PageTitleService } from '../../../services/core/page-title.service';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { lucideBan, lucideSave, lucideTrash2 } from '@ng-icons/lucide';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-admin-messages-form',
  imports: [
    LoadingButtonComponent,
    ReactiveFormsModule,
    TranslocoDirective,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    HlmInput,
    HlmTextarea,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './admin-messages-form.component.html',
  styleUrl: './admin-messages-form.component.scss',
  providers: [provideIcons({ lucideBan, lucideSave, lucideTrash2 })],
})
export class AdminMessagesFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;

  public adminMessageForm: FormGroup;
  public loadingState = signal(LoadingState.LOADING);
  public loadingStates = LoadingState;
  public adminMessage: AdminMessage;
  public editMode = false;
  /** The message to edit could not be loaded. */
  public readonly loadFailed = signal(false);
  private messageId: string | null = null;

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private adminMessagesService = inject(AdminMessagesService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  ngOnInit() {
    this.buildForm();
    this.messageId = this.route.snapshot.paramMap.get('message-id');
    if (this.messageId) {
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('editAdminMessageFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.editMode = true;
      this.setPageTitle();
      this.adminMessageForm.disable();
      this.loadAdminMessage();
    } else {
      this.setPageTitle();
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('adminMessageFormBrowserTitle'))} - ${instanceName}`,
          );
        });
      this.loadingState.set(LoadingState.DEFAULT);
    }
  }

  /** Loads the message to edit. Also called to try again after a failed load. */
  loadAdminMessage(): void {
    this.loadFailed.set(false);
    this.adminMessagesService
      .getMessage(this.messageId)
      .pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          // An ended session is handled by the login flow, it is not an
          // error to report.
          return e.status === 401 ? EMPTY : throwError(() => e);
        }),
      )
      .subscribe((adminMessage) => {
        this.adminMessage = adminMessage;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
      });
  }

  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode
          ? marker('adminMessages.form.editAdminMessageTitle')
          : marker('adminMessages.form.createAdminMessageTitle'),
      ),
    );
  }

  private buildForm() {
    this.adminMessageForm = this.fb.group({
      title: [null, [Validators.required, Validators.maxLength(200)]],
      text: [null, [Validators.required, Validators.maxLength(10000)]],
    });
  }

  private setFormValue() {
    this.adminMessageForm.enable();
    this.adminMessageForm.patchValue({
      title: this.adminMessage.title,
      text: this.adminMessage.text,
    });
  }

  cancel() {
    this.router.navigate(['/admin-messages']);
  }

  public saveAdminMessage() {
    if (this.adminMessageForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const adminMessage = new AdminMessage();
      adminMessage.title = this.adminMessageForm.get('title').value;
      adminMessage.text = this.adminMessageForm.get('text').value;
      if (this.adminMessage) {
        adminMessage.id = this.adminMessage.id;
        this.adminMessagesService.updateMessage(adminMessage).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('ADMIN_MESSAGE_UPDATED'));
            this.router.navigate(['/admin-messages']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      } else {
        this.adminMessagesService.createMessage(adminMessage).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('ADMIN_MESSAGE_CREATED'));
            this.router.navigate(['/admin-messages']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      }
    } else {
      this.formDirective.markAsTouched();
    }
  }

  confirmDeleteAdminMessage(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('adminMessages.askReallyWantToDeleteAdminMessage'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('adminMessages.yesDelete'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('adminMessages.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deleteAdminMessage();
      },
    });
  }

  public deleteAdminMessage() {
    this.adminMessagesService.deleteMessage(this.adminMessage).subscribe(() => {
      this.store.dispatch(toastNotification('ADMIN_MESSAGE_DELETED'));
      this.router.navigate(['/admin-messages']);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }
}
