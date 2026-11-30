import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { CdkMenuTrigger } from '@angular/cdk/menu';

/**
 * Second click on the user menu only closes it.
 *
 * The open menu drops focus on pointerdown and closes before the trigger's
 * click handler runs. That click then sees a closed menu and opens it again.
 * When the menu was already open at pointerdown, this swallows the click.
 */
@Directive({
  selector: '[lcAuthMenuTrigger]',
})
export class AuthMenuTriggerDirective {
  private readonly trigger = inject(CdkMenuTrigger, { self: true });
  private readonly element = inject(ElementRef<HTMLElement>).nativeElement;
  private readonly document = inject(DOCUMENT);

  constructor() {
    let closeOnClick = false;
    const onPointerDown = () => {
      closeOnClick = this.trigger.isOpen();
    };
    const onPointerRelease = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node) || !this.element.contains(target)) {
        closeOnClick = false;
      }
    };
    const onClick = (event: Event) => {
      if (!closeOnClick) {
        return;
      }
      closeOnClick = false;
      this.trigger.close();
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    this.element.addEventListener('pointerdown', onPointerDown, true);
    this.element.addEventListener('click', onClick, true);
    this.document.addEventListener('pointerup', onPointerRelease, true);
    this.document.addEventListener('pointercancel', onPointerRelease, true);
    inject(DestroyRef).onDestroy(() => {
      this.element.removeEventListener('pointerdown', onPointerDown, true);
      this.element.removeEventListener('click', onClick, true);
      this.document.removeEventListener('pointerup', onPointerRelease, true);
      this.document.removeEventListener(
        'pointercancel',
        onPointerRelease,
        true,
      );
    });
  }
}
