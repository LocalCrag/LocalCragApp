import { Component, inject, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Store } from '@ngrx/store';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBan, lucidePlus, lucideSave } from '@ng-icons/lucide';
import { DestroyRef } from '@angular/core';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { Line } from '../../../models/line';
import { Video } from '../../../models/video';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { LinesService } from '../../../services/crud/lines.service';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LineVideoFormComponent } from '../line-video-form/line-video-form.component';

export interface AddLineVideoDialogData {
  lineSlug: string;
  video?: Video | null;
}

export function openAddLineVideoDialog(
  dialogService: HlmDialogService,
  transloco: TranslocoService,
  lineSlug: string,
): BrnDialogRef<Line> {
  return openLineVideoDialog(dialogService, transloco, lineSlug, null);
}

export function openEditLineVideoDialog(
  dialogService: HlmDialogService,
  transloco: TranslocoService,
  lineSlug: string,
  video: Video,
): BrnDialogRef<Line> {
  return openLineVideoDialog(dialogService, transloco, lineSlug, video);
}

function openLineVideoDialog(
  dialogService: HlmDialogService,
  transloco: TranslocoService,
  lineSlug: string,
  video: Video | null,
): BrnDialogRef<Line> {
  return dialogService.open(AddLineVideoDialogComponent, {
    title: transloco.translate(
      video
        ? marker('line.line.editVideoButtonLabel')
        : marker('line.lineForm.addVideoButtonLabel'),
    ),
    contentClass: 'sm:max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto',
    context: { lineSlug, video },
  });
}

@Component({
  selector: 'lc-add-line-video-dialog',
  templateUrl: './add-line-video-dialog.component.html',
  styleUrl: './add-line-video-dialog.component.scss',
  providers: [provideIcons({ lucideBan, lucidePlus, lucideSave })],
  imports: [
    ReactiveFormsModule,
    TranslocoDirective,
    NgIcon,
    LoadingButtonComponent,
    HlmButton,
    LineVideoFormComponent,
  ],
})
export class AddLineVideoDialogComponent {
  @ViewChild(LineVideoFormComponent) videoForm: LineVideoFormComponent;

  public readonly saving = signal(false);
  private dialogContext = injectBrnDialogContext<AddLineVideoDialogData>();
  public readonly editing = !!this.dialogContext.video?.id;
  public readonly form = inject(FormBuilder).group({
    video: [
      Video.forLineForm(
        this.dialogContext.video ?? null,
        inject(TranslocoService).translate(marker('videoTitle')),
      ),
    ],
  });
  private ref = inject(BrnDialogRef<Line>);
  private linesService = inject(LinesService);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);

  cancel() {
    this.ref.close();
  }

  save() {
    if (this.saving() || this.videoForm?.uploading()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    const video: Video = this.form.get('video').value;
    const videoId = this.dialogContext.video?.id;
    const saved = videoId
      ? this.linesService.updateLineVideo(
          this.dialogContext.lineSlug,
          videoId,
          video,
        )
      : this.linesService.addLineVideo(this.dialogContext.lineSlug, video);
    saved.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (line) => this.ref.close(line),
      error: () => {
        this.saving.set(false);
        this.store.dispatch(toastNotification('UNKNOWN_ERROR'));
      },
    });
  }
}
