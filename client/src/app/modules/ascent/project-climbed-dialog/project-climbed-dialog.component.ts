import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';

export interface ProjectClimbedDialogContext {
  lineName: string;
  confirm: () => void;
}

@Component({
  selector: 'lc-project-climbed-dialog',
  templateUrl: './project-climbed-dialog.component.html',
  styleUrl: './project-climbed-dialog.component.scss',
  imports: [TranslocoDirective, HlmButton],
})
export class ProjectClimbedDialogComponent {
  private readonly dialogRef = inject(BrnDialogRef);
  private readonly context =
    injectBrnDialogContext<ProjectClimbedDialogContext>();

  readonly lineName = this.context.lineName;

  confirm(): void {
    const action = this.context.confirm;
    this.dialogRef.close();
    action();
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
