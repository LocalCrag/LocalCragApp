import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnInit,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { Reactions } from '../../../models/reactions';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo, lucideMessageSquare, lucidePlus } from '@ng-icons/lucide';
import { BrnPopover } from '@spartan-ng/brain/popover';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { ReactionsService } from '../../../services/crud/reactions.service';
import { Store } from '@ngrx/store';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { take } from 'rxjs/operators';
import { User } from '../../../models/user';
import { ReactionsInfoModalComponent } from '../reactions-info-modal/reactions-info-modal.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { LCObject } from '../../../models/object';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { selectSoftGating } from '../../../ngrx/selectors/instance-settings.selectors';
import { openAccountPrompt } from '../../core/account-prompt-dialog/account-prompt-dialog.component';

@Component({
  selector: 'lc-social-interaction-wrapper',
  imports: [...HlmPopoverImports, HasPermissionDirective, NgIcon],
  templateUrl: './social-interaction-wrapper.component.html',
  styleUrl: './social-interaction-wrapper.component.scss',
  providers: [provideIcons({ lucideInfo, lucideMessageSquare, lucidePlus })],
})
export class SocialInteractionWrapperComponent implements OnInit, OnChanges {
  @Input() reactions: Reactions;
  @Input() targetType: string;
  @Input() targetId: string;
  @Input() createdById: string;
  @Input() hideReactionBar = false;
  /** When set, show a comment control left of the reaction bar. */
  @Input() commentTarget: LCObject | null = null;
  @Input() commentCount = 0;
  @Output() reactionsChange = new EventEmitter<Reactions>();
  @Output() commentClick = new EventEmitter<void>();
  @ViewChild('popover') popover?: BrnPopover;
  @ViewChild('reactionBar') reactionBar: ElementRef<HTMLElement>;

  readonly availableReactions = ['💪', '❤️', '👍', '🤯', '🔥', '🎉', '😀'];
  readonly myReaction = signal<string | null>(null);
  readonly isPickerOpen = signal(false);
  readonly softGating = signal(false);

  private readonly currentUser = signal<User | null>(null);
  private readonly outsideClick = new OutsideClickGuard(inject(DOCUMENT));
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private reactionsService = inject(ReactionsService);
  private store = inject(Store);
  private dialogService = inject(HlmDialogService);
  private translocoService = inject(TranslocoService);
  private destroyRef = inject(DestroyRef);
  private static currentPicker: SocialInteractionWrapperComponent | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.outsideClick.clear();
      this.cancelPress();
      if (SocialInteractionWrapperComponent.currentPicker === this) {
        SocialInteractionWrapperComponent.currentPicker = null;
      }
    });
  }

  ngOnInit(): void {
    this.store
      .select(selectCurrentUser)
      .pipe(take(1))
      .subscribe((user) => {
        this.currentUser.set(user);
        this.syncMyReaction();
      });
    this.store
      .select(selectSoftGating)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((softGating) => {
        this.softGating.set(softGating);
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.syncMyReaction();
    if (changes['hideReactionBar']?.currentValue && this.popover) {
      this.popover?.close();
    }
  }

  private syncMyReaction(): void {
    const currentUser = this.currentUser();
    if (!this.reactions || !currentUser) {
      this.myReaction.set(null);
      return;
    }
    const existing = this.reactions.find((r) => r.user.id === currentUser.id);
    this.myReaction.set(existing ? existing.emoji : null);
  }

  get sortedReactions(): { emoji: string; count: number }[] {
    if (!this.reactions) return [];
    const counts = new Map<string, number>();
    for (const r of this.reactions) {
      counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([emoji, count]) => ({ emoji, count }))
      .sort((a, b) => b.count - a.count);
  }

  get isDisabled(): boolean {
    const currentUser = this.currentUser();
    return (
      !!currentUser && !!this.createdById && currentUser.id === this.createdById
    );
  }

  get canOpenPicker(): boolean {
    return !!this.currentUser() && !this.isDisabled && !this.hideReactionBar;
  }

  get isLoggedIn(): boolean {
    return !!this.currentUser();
  }

  get promptForAccount(): boolean {
    return !this.isLoggedIn && this.softGating();
  }

  get totalReactions(): number {
    return this.reactions?.length ?? 0;
  }

  get showComments(): boolean {
    return !!this.commentTarget?.id && !this.hideReactionBar;
  }

  get commentAriaLabel(): string {
    return this.translocoService.translate(marker('comments.ascentDialogAria'));
  }

  openCommentsDialog(event: MouseEvent): void {
    event.stopPropagation();
    if (!this.commentTarget?.id) {
      return;
    }
    if (!this.isLoggedIn && this.commentCount === 0) {
      if (this.softGating()) {
        openAccountPrompt(this.dialogService, this.translocoService);
      }
      return;
    }
    this.commentClick.emit();
  }

  openPicker(event: MouseEvent): void {
    if (this.hideReactionBar) {
      return;
    }
    if (!this.currentUser()) {
      if (this.totalReactions > 0) {
        this.openInfoModal(event);
      }
      return;
    }
    if (!this.canOpenPicker || !this.popover) {
      if (this.totalReactions > 0) {
        this.openInfoModal(event);
      }
      return;
    }
    this.popover?.toggle();
  }

  onPopoverState(state: 'open' | 'closed'): void {
    if (state === 'open') {
      this.onPickerShow();
    } else {
      this.onPickerHide();
    }
  }

  onPickerShow(): void {
    this.keepSinglePicker();
    this.isPickerOpen.set(true);
  }

  onPickerHide(): void {
    this.isPickerOpen.set(false);
    if (SocialInteractionWrapperComponent.currentPicker === this) {
      SocialInteractionWrapperComponent.currentPicker = null;
    }
  }

  onTouchStart(): void {
    if (this.hideReactionBar) {
      return;
    }
    this.cancelPress();
    this.outsideClick.clear();
    this.pressTimer = setTimeout(() => this.showFromLongPress(), 500);
  }

  onTouchMove(): void {
    if (this.pressTimer !== null) {
      this.cancelPress();
    }
  }

  onTouchEnd(event?: TouchEvent): void {
    const stillWaiting = this.pressTimer !== null;
    this.cancelPress();
    if (stillWaiting || !this.outsideClick.active) {
      return;
    }
    event?.preventDefault();
    this.outsideClick.releaseAfter(700);
  }

  onContextMenu(event: Event): void {
    if (this.pressTimer !== null || this.outsideClick.active) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  openInfoModal(event?: MouseEvent): void {
    event?.stopPropagation();
    this.closeOtherPicker();
    this.dialogService.open(ReactionsInfoModalComponent, {
      contentClass: 'sm:max-w-md',
      context: {
        reactions: this.reactions,
      },
    });
  }

  selectReaction(emoji: string): void {
    if (this.myReaction() === emoji) {
      this.reactionsService
        .deleteReaction(this.targetType, this.targetId)
        .subscribe((reactions) => {
          this.reactionsChange.emit(reactions);
        });
    } else {
      const request$ = this.myReaction()
        ? this.reactionsService.updateReaction(
            this.targetType,
            this.targetId,
            emoji,
          )
        : this.reactionsService.createReaction(
            this.targetType,
            this.targetId,
            emoji,
          );
      request$.subscribe((reactions) => {
        this.reactionsChange.emit(reactions);
      });
    }
    this.popover?.close();
  }

  private showFromLongPress(): void {
    this.pressTimer = null;
    const showList = this.totalReactions > 0;
    const showPicker = !showList && this.canOpenPicker && !!this.popover;
    if (!showList && !showPicker) {
      return;
    }
    this.outsideClick.arm();
    if (showList) {
      this.openInfoModal();
      return;
    }
    this.keepSinglePicker();
    this.popover?.open();
  }

  private keepSinglePicker(): void {
    const previous = SocialInteractionWrapperComponent.currentPicker;
    SocialInteractionWrapperComponent.currentPicker = this;
    if (previous && previous !== this) {
      previous.popover?.close();
    }
  }

  private closeOtherPicker(): void {
    const previous = SocialInteractionWrapperComponent.currentPicker;
    if (!previous || previous === this) {
      return;
    }
    SocialInteractionWrapperComponent.currentPicker = null;
    previous.popover?.close();
  }

  private cancelPress(): void {
    if (this.pressTimer !== null) {
      clearTimeout(this.pressTimer);
      this.pressTimer = null;
    }
  }
}

/**
 * A long-press opens the overlay while the finger is still down. The click
 * and context menu for that press land outside the overlay and would close it.
 */
class OutsideClickGuard {
  private stop: ((event: Event) => void) | null = null;
  private releaseTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private document: Document) {}

  get active(): boolean {
    return this.stop !== null;
  }

  arm(): void {
    this.clear();
    this.stop = (event: Event) => {
      const insideOverlay =
        event.type === 'click' &&
        event.target instanceof Element &&
        !!event.target.closest('.cdk-overlay-pane');
      if (insideOverlay) {
        this.clear();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'click') {
        this.clear();
      }
    };
    this.document.addEventListener('click', this.stop, true);
    this.document.addEventListener('contextmenu', this.stop, true);
  }

  releaseAfter(ms: number): void {
    if (!this.stop || this.releaseTimer !== null) {
      return;
    }
    this.releaseTimer = setTimeout(() => this.clear(), ms);
  }

  clear(): void {
    if (this.releaseTimer !== null) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
    }
    if (!this.stop) {
      return;
    }
    this.document.removeEventListener('click', this.stop, true);
    this.document.removeEventListener('contextmenu', this.stop, true);
    this.stop = null;
  }
}
