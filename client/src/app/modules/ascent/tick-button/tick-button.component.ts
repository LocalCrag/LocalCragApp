import {
  Component,
  Input,
  ViewEncapsulation,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgClass } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { Line } from '../../../models/line';
import { AscentFormComponent } from '../ascent-form/ascent-form.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { ProjectClimbedDialogComponent } from '../project-climbed-dialog/project-climbed-dialog.component';
import { AccountPromptDialogComponent } from '../../core/account-prompt-dialog/account-prompt-dialog.component';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import {
  selectIsLoggedIn,
  selectIsModerator,
} from '../../../ngrx/selectors/auth.selectors';
import {
  selectInstanceSettingsState,
  selectSoftGating,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { combineLatest } from 'rxjs';
import { take } from 'rxjs/operators';
function openVisitorAccountPrompt(dialogService: HlmDialogService): void {
  dialogService.open(AccountPromptDialogComponent, {
    contentClass: 'sm:max-w-md',
  });
}

@Component({
  selector: 'lc-tick-button',
  imports: [HlmButton, NgClass, NgIcon, TranslocoDirective],
  templateUrl: './tick-button.component.html',
  styleUrl: './tick-button.component.scss',
  providers: [provideIcons({ lucideCheck })],
  encapsulation: ViewEncapsulation.None,
})
export class TickButtonComponent {
  @Input() line: Line;
  @Input() ticked: boolean;
  @Input() showLabel: boolean;

  public readonly visible = signal(false);

  private loggedIn = false;
  private gymMode = false;
  private displayUserGrades = false;
  private dialogService = inject(HlmDialogService);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);

  constructor() {
    combineLatest([
      this.store.select(selectIsLoggedIn),
      this.store.select(selectSoftGating),
      this.store.select(selectInstanceSettingsState),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([loggedIn, softGating, settings]) => {
        this.loggedIn = loggedIn;
        this.gymMode = settings.gymMode;
        this.displayUserGrades = settings.displayUserGrades;
        this.visible.set(loggedIn || softGating);
      });
  }

  /**
   * Drafts are waiting for review. In gym mode an ungraded line has no
   * suggestion flow, so that tick is disabled too.
   */
  get tickDisabled(): boolean {
    if (this.ticked || this.line?.publicationStatus === 'draft') {
      return true;
    }
    if (!this.gymMode) {
      return false;
    }
    const gradeValue = this.displayUserGrades
      ? this.line?.userGradeValue
      : this.line?.authorGradeValue;
    return !(gradeValue >= 0);
  }

  addAscent(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (this.tickDisabled) {
      return;
    }
    if (!this.loggedIn) {
      openVisitorAccountPrompt(this.dialogService);
      return;
    }
    openTickDialog(
      this.dialogService,
      this.store,
      this.translocoService,
      this.router,
      this.line,
    );
  }
}

/** Opens the ascent dialog, or the project-climbed dialog when the line has no grade. */
export function openTickDialog(
  dialogService: HlmDialogService,
  store: Store,
  translocoService: TranslocoService,
  router: Router,
  line: Line,
): void {
  combineLatest([
    store.select(selectIsLoggedIn),
    store.select(selectIsModerator),
    store.select(selectInstanceSettingsState),
  ])
    .pipe(take(1))
    .subscribe(([loggedIn, moderator, instanceSettings]) => {
      if (!loggedIn) {
        openVisitorAccountPrompt(dialogService);
        return;
      }
      if (line.publicationStatus === 'draft') {
        return;
      }
      const gradeValue = instanceSettings.displayUserGrades
        ? line.userGradeValue
        : line.authorGradeValue;
      if (gradeValue >= 0) {
        dialogService.open(AscentFormComponent, {
          context: { line },
          contentClass: 'sm:max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto',
        });
        return;
      }
      if (instanceSettings.gymMode || !line.routerLink) {
        return;
      }
      const routerLink = line.routerLink;
      dialogService.open(ProjectClimbedDialogComponent, {
        title: translocoService.translate(
          marker('projectClimbedForm.dialogTitle'),
        ),
        contentClass: 'sm:max-w-lg',
        context: {
          lineName: line.name,
          confirm: () => {
            void router.navigate([routerLink, moderator ? 'edit' : 'suggest']);
          },
        },
      });
    });
}
