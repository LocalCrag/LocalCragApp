import {
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideUpload } from '@ng-icons/lucide';
import { Store } from '@ngrx/store';
import { selectIsMobile } from '../../../../../ngrx/selectors/device.selectors';
import { filesMatchingAccept } from './file-drop';

/**
 * Dashed file target for desktop upload views. Mobile projects the browse
 * control without the drop chrome.
 */
@Component({
  selector: 'lc-file-drop-zone',
  templateUrl: './file-drop-zone.component.html',
  styleUrl: './file-drop-zone.component.scss',
  host: {
    '[class.is-mobile]': 'isMobile()',
  },
  imports: [NgIcon],
  providers: [provideIcons({ lucideUpload })],
})
export class FileDropZoneComponent {
  readonly hint = input('');
  readonly accept = input('');
  readonly multiple = input(false);
  readonly disabled = input(false);
  readonly filesDropped = output<File[]>();

  readonly dragActive = signal(false);
  readonly isMobile = toSignal(inject(Store).select(selectIsMobile), {
    initialValue: false,
  });

  private host = inject(ElementRef<HTMLElement>);

  private dragDepth = 0;

  onDragEnter(event: DragEvent): void {
    if (!this.canAcceptDrag(event)) {
      return;
    }
    event.preventDefault();
    this.dragDepth += 1;
    this.dragActive.set(true);
  }

  onDragOver(event: DragEvent): void {
    if (!this.canAcceptDrag(event)) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  onDragLeave(event: DragEvent): void {
    if (this.isMobile()) {
      return;
    }
    event.preventDefault();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.dragActive.set(false);
    }
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragDepth = 0;
    this.dragActive.set(false);
    if (this.isMobile() || this.disabled()) {
      return;
    }
    const files = filesMatchingAccept(
      Array.from(event.dataTransfer?.files ?? []),
      this.accept(),
      this.multiple(),
    );
    if (files.length) {
      this.filesDropped.emit(files);
    }
  }

  /** Opens the projected file input. The browse control stays for the keyboard. */
  openBrowser(): void {
    if (this.isMobile() || this.disabled()) {
      return;
    }
    const input = this.host.nativeElement.querySelector(
      'input[type="file"]:not(:disabled)',
    ) as HTMLInputElement | null;
    input?.click();
  }

  private canAcceptDrag(event: DragEvent): boolean {
    if (this.isMobile() || this.disabled()) {
      return false;
    }
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
  }
}
