import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { HelpTipComponent } from './help-tip.component';

describe('HelpTipComponent', () => {
  let fixture: ComponentFixture<HelpTipComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HelpTipComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(HelpTipComponent);
    fixture.componentRef.setInput('text', 'How this setting works');
    fixture.detectChanges();
  });

  afterEach(() => {
    document
      .querySelectorAll('.cdk-overlay-container')
      .forEach((node) => node.remove());
  });

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  function openHelp(): HTMLElement | null {
    return document.querySelector('.cdk-overlay-container [data-state="open"]');
  }

  it('stays closed when a touch pointer enters', () => {
    button().dispatchEvent(
      new PointerEvent('pointerenter', { pointerType: 'touch', bubbles: true }),
    );
    fixture.detectChanges();

    expect(openHelp()).toBeNull();
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on tap and closes on a second tap', () => {
    button().click();
    fixture.detectChanges();

    expect(openHelp()?.textContent).toContain('How this setting works');
    expect(button().getAttribute('aria-expanded')).toBe('true');

    button().click();
    fixture.detectChanges();

    expect(openHelp()).toBeNull();
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on mouse hover and closes after the pointer leaves', () => {
    vi.useFakeTimers();
    try {
      button().dispatchEvent(
        new PointerEvent('pointerenter', {
          pointerType: 'mouse',
          bubbles: true,
        }),
      );
      fixture.detectChanges();

      expect(openHelp()?.textContent).toContain('How this setting works');

      button().dispatchEvent(
        new PointerEvent('pointerleave', {
          pointerType: 'mouse',
          bubbles: true,
        }),
      );
      vi.advanceTimersByTime(200);
      fixture.detectChanges();

      expect(openHelp()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
