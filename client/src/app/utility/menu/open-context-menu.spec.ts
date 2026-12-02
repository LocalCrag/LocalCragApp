import { OverlayContainer } from '@angular/cdk/overlay';
import { CdkContextMenuTrigger } from '@angular/cdk/menu';
import { Component, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HlmContextMenuTrigger } from '@spartan-ng/helm/context-menu';
import {
  HlmDropdownMenu,
  HlmDropdownMenuItem,
} from '@spartan-ng/helm/dropdown-menu';
import { menuMouseEventFrom, openContextMenuAt } from './open-context-menu';

@Component({
  imports: [HlmContextMenuTrigger, HlmDropdownMenu, HlmDropdownMenuItem],
  template: `
    <button
      type="button"
      data-cy="line-row"
      (contextmenu)="onContextMenu($event)"
    >
      Line
    </button>
    <div
      class="sr-only"
      #lineMenuHost
      [hlmContextMenuTrigger]="lineContextMenu"
    ></div>
    <ng-template #lineContextMenu>
      <div hlmDropdownMenu data-cy="line-context-menu">
        <button hlmDropdownMenuItem type="button">Open in new tab</button>
      </div>
    </ng-template>
  `,
})
class LineMenuHarness {
  @ViewChild('lineMenuHost', { read: CdkContextMenuTrigger })
  trigger?: CdkContextMenuTrigger;

  onContextMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    openContextMenuAt(this.trigger, event);
  }
}

function pointerEvent(
  type: string,
  point: { x: number; y: number },
  init: MouseEventInit = {},
): MouseEvent {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: point.x,
    clientY: point.y,
    ...init,
  });
}

describe('menuMouseEventFrom', () => {
  it('keeps a mouse event', () => {
    const event = new MouseEvent('contextmenu', {
      clientX: 3,
      clientY: 4,
      button: 2,
    });
    expect(menuMouseEventFrom(event)).toBe(event);
  });

  it('copies a touch point onto a mouse event', () => {
    const event = new Event('touchstart');
    Object.assign(event, {
      changedTouches: [{ clientX: 12, clientY: 18 }],
    });
    const mouse = menuMouseEventFrom(event);
    expect(mouse.clientX).toBe(12);
    expect(mouse.clientY).toBe(18);
  });
});

describe('openContextMenuAt', () => {
  let fixture: ComponentFixture<LineMenuHarness>;
  let overlay: OverlayContainer;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LineMenuHarness],
    }).compileComponents();
    fixture = TestBed.createComponent(LineMenuHarness);
    overlay = TestBed.inject(OverlayContainer);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.componentInstance.trigger?.close();
    fixture.destroy();
    overlay.ngOnDestroy();
  });

  function row(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('[data-cy="line-row"]');
  }

  function menu(): HTMLElement | null {
    return document.querySelector('[data-cy="line-context-menu"]');
  }

  it('stays open after the auxclick that follows a right-click', () => {
    const point = { x: 40, y: 50 };
    row().dispatchEvent(
      pointerEvent('contextmenu', point, { button: 2, buttons: 2 }),
    );

    expect(menu()).toBeTruthy();

    row().dispatchEvent(
      pointerEvent('auxclick', point, { button: 2, buttons: 0 }),
    );
    fixture.detectChanges();

    expect(menu()).toBeTruthy();
  });

  it('stays open when a second right-click moves it', () => {
    const first = { x: 40, y: 50 };
    const second = { x: 120, y: 80 };
    row().dispatchEvent(
      pointerEvent('contextmenu', first, { button: 2, buttons: 2 }),
    );
    row().dispatchEvent(
      pointerEvent('auxclick', first, { button: 2, buttons: 0 }),
    );

    row().dispatchEvent(
      pointerEvent('contextmenu', second, { button: 2, buttons: 2 }),
    );
    row().dispatchEvent(
      pointerEvent('auxclick', second, { button: 2, buttons: 0 }),
    );
    fixture.detectChanges();

    expect(menu()).toBeTruthy();
  });

  it('closes on a later click outside the menu', () => {
    const point = { x: 40, y: 50 };
    row().dispatchEvent(
      pointerEvent('contextmenu', point, { button: 2, buttons: 2 }),
    );
    row().dispatchEvent(
      pointerEvent('auxclick', point, { button: 2, buttons: 0 }),
    );

    document.body.dispatchEvent(
      pointerEvent('click', { x: 1, y: 1 }, { button: 0 }),
    );
    fixture.detectChanges();

    expect(menu()).toBeNull();
  });
});
