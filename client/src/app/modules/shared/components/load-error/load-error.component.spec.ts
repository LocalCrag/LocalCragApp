import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LoadErrorComponent } from './load-error.component';

describe('LoadErrorComponent', () => {
  let fixture: ComponentFixture<LoadErrorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        LoadErrorComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'loadError.message': 'Default message',
              'loadError.retry': 'Try again',
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(LoadErrorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(): HTMLButtonElement {
    return element().querySelector('button');
  }

  it('should announce the default message and label the button', () => {
    const alert = element().querySelector('[role="alert"]');

    expect(alert.textContent.trim()).toBe('Default message');
    expect(button().textContent.trim()).toBe('Try again');
    expect(button().type).toBe('button');
    expect(button().disabled).toBe(false);
  });

  it('should show the message passed in by the caller', async () => {
    fixture.componentRef.setInput('message', 'The scales could not be loaded.');
    await fixture.whenStable();

    expect(element().querySelector('[role="alert"]').textContent.trim()).toBe(
      'The scales could not be loaded.',
    );
  });

  it('should emit retry when the button is pressed', () => {
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);

    button().click();

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('should disable the button and mark it busy while retrying', async () => {
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentRef.setInput('retrying', true);
    await fixture.whenStable();

    button().click();

    expect(button().disabled).toBe(true);
    expect(button().getAttribute('aria-busy')).toBe('true');
    expect(retry).not.toHaveBeenCalled();
  });
});
