import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { TranslocoService } from '@jsverse/transloco';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnPopover } from '@spartan-ng/brain/popover';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { selectSoftGating } from '../../../ngrx/selectors/instance-settings.selectors';
import { ReactionsService } from '../../../services/crud/reactions.service';
import { LCObject } from '../../../models/object';
import { Reaction } from '../../../models/reactions';
import { User } from '../../../models/user';
import { SocialInteractionWrapperComponent } from './social-interaction-wrapper.component';

describe('SocialInteractionWrapperComponent long-press', () => {
  let fixture: ComponentFixture<SocialInteractionWrapperComponent>;
  let component: SocialInteractionWrapperComponent;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let popoverOpen: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    dialogOpen = vi.fn();
    popoverOpen = vi.fn();

    await TestBed.configureTestingModule({
      imports: [SocialInteractionWrapperComponent],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectCurrentUser, value: { id: 'me' } },
            { selector: selectSoftGating, value: false },
          ],
        }),
        { provide: ReactionsService, useValue: {} },
        { provide: HlmDialogService, useValue: { open: dialogOpen } },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    })
      .overrideComponent(SocialInteractionWrapperComponent, {
        set: { template: '', imports: [] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SocialInteractionWrapperComponent);
    component = fixture.componentInstance;
    component.reactions = [];
    component.createdById = 'author';
    component.targetType = 'ascent';
    component.targetId = 'ascent-1';
    component.commentTarget = { id: 'ascent-1' } as LCObject;
    fixture.detectChanges();
    component.popover = {
      open: popoverOpen,
      toggle: vi.fn(),
      close: vi.fn(),
    } as unknown as BrnPopover;
  });

  afterEach(() => {
    fixture.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  function longPress(): void {
    component.onTouchStart();
    vi.advanceTimersByTime(500);
  }

  function click(target: Element = document.body): MouseEvent {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  }

  it('opens the picker on long-press and swallows the trailing click and context menu', () => {
    longPress();

    expect(popoverOpen).toHaveBeenCalledTimes(1);

    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);

    const trailingClick = click();
    expect(trailingClick.defaultPrevented).toBe(true);
    expect(popoverOpen).toHaveBeenCalledTimes(1);

    const laterClick = click();
    expect(laterClick.defaultPrevented).toBe(false);
  });

  it('lets a tap inside the open overlay through so an emoji can be chosen', () => {
    longPress();
    const pane = document.createElement('div');
    pane.className = 'cdk-overlay-pane';
    const emoji = document.createElement('button');
    pane.appendChild(emoji);
    document.body.appendChild(pane);

    const emojiClick = click(emoji);

    expect(emojiClick.defaultPrevented).toBe(false);
    pane.remove();
  });

  it('swallows a click on the dialog backdrop so the reactions list stays open', () => {
    const reaction = new Reaction();
    reaction.emoji = '🔥';
    reaction.user = { id: 'author' } as User;
    component.reactions = [reaction];

    longPress();

    expect(dialogOpen).toHaveBeenCalledTimes(1);
    expect(popoverOpen).not.toHaveBeenCalled();

    const backdrop = document.createElement('div');
    backdrop.className = 'cdk-overlay-backdrop';
    document.body.appendChild(backdrop);
    const backdropClick = click(backdrop);

    expect(backdropClick.defaultPrevented).toBe(true);
    backdrop.remove();
  });

  it('does not swallow a short tap, so commenting still opens', () => {
    const emitted = vi.fn();
    component.commentClick.subscribe(emitted);

    component.onTouchStart();
    vi.advanceTimersByTime(200);
    const touchEnd = new Event('touchend', { cancelable: true });
    component.onTouchEnd(touchEnd as TouchEvent);

    expect(touchEnd.defaultPrevented).toBe(false);
    expect(click().defaultPrevented).toBe(false);
    expect(popoverOpen).not.toHaveBeenCalled();

    component.openCommentsDialog(new MouseEvent('click', { cancelable: true }));
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('opens comments again once the long-press click has been swallowed', () => {
    const emitted = vi.fn();
    component.commentClick.subscribe(emitted);
    longPress();

    expect(click().defaultPrevented).toBe(true);
    component.openCommentsDialog(new MouseEvent('click', { cancelable: true }));
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it('blocks the browser context menu while a long-press is pending', () => {
    component.onTouchStart();
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    component.onContextMenu(menu);
    expect(menu.defaultPrevented).toBe(true);

    component.onTouchEnd();
    const desktopMenu = new MouseEvent('contextmenu', { cancelable: true });
    component.onContextMenu(desktopMenu);
    expect(desktopMenu.defaultPrevented).toBe(false);
  });

  it('keeps the picker open while the finger stays down, then releases after lift', () => {
    longPress();
    vi.advanceTimersByTime(2000);
    const menuWhileHeld = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(menuWhileHeld);
    expect(menuWhileHeld.defaultPrevented).toBe(true);

    component.onTouchEnd(
      new Event('touchend', { cancelable: true }) as TouchEvent,
    );
    vi.advanceTimersByTime(700);
    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
  });

  it('closes the picker that is already open before opening another', () => {
    const otherFixture = TestBed.createComponent(
      SocialInteractionWrapperComponent,
    );
    const other = otherFixture.componentInstance;
    other.reactions = [];
    other.createdById = 'author';
    other.targetId = 'ascent-2';
    otherFixture.detectChanges();
    const otherOpen = vi.fn();
    other.popover = {
      open: otherOpen,
      toggle: vi.fn(),
      close: vi.fn(),
    } as unknown as BrnPopover;

    longPress();
    other.onTouchStart();
    vi.advanceTimersByTime(500);

    expect(component.popover?.close).toHaveBeenCalledTimes(1);
    expect(otherOpen).toHaveBeenCalledTimes(1);
    expect(popoverOpen).toHaveBeenCalledTimes(1);

    otherFixture.destroy();
  });

  it('closes another picker when a long-press opens the reactions list', () => {
    longPress();
    const reaction = new Reaction();
    reaction.emoji = '🔥';
    reaction.user = { id: 'author' } as User;

    const otherFixture = TestBed.createComponent(
      SocialInteractionWrapperComponent,
    );
    const other = otherFixture.componentInstance;
    other.reactions = [reaction];
    other.createdById = 'author';
    other.targetId = 'ascent-2';
    otherFixture.detectChanges();
    other.popover = {
      open: vi.fn(),
      toggle: vi.fn(),
      close: vi.fn(),
    } as unknown as BrnPopover;

    other.onTouchStart();
    vi.advanceTimersByTime(500);

    expect(component.popover?.close).toHaveBeenCalledTimes(1);
    expect(dialogOpen).toHaveBeenCalledTimes(1);
    otherFixture.destroy();
  });
});
