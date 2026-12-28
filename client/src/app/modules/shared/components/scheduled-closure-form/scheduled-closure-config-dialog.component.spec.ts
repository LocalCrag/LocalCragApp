import { ApplicationInitStatus, Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LanguageService } from '../../../../services/core/language.service';
import { ScheduledClosureConfigDialogComponent } from './scheduled-closure-config-dialog.component';

// Opens the dialog the way the closable form does: from the parent's own button.
@Component({
  imports: [ScheduledClosureConfigDialogComponent],
  template: `
    <button type="button" (click)="dialog().open()">schedule</button>
    <lc-scheduled-closure-config-dialog />
  `,
})
class HostComponent {
  readonly dialog = viewChild.required(ScheduledClosureConfigDialogComponent);
}

describe('ScheduledClosureConfigDialogComponent', () => {
  afterEach(() => {
    document.body
      .querySelectorAll('.cdk-overlay-container')
      .forEach((element) => element.remove());
  });

  it('shows the dialog when the parent opens it', async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        { provide: LanguageService, useValue: { calculatedLanguage: 'en' } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(HostComponent);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    expect(document.body.querySelector('[hlmDialogTitle]')).toBeNull();

    (fixture.nativeElement as HTMLElement).querySelector('button').click();
    await fixture.whenStable();

    expect(document.body.querySelector('[hlmDialogTitle]')).not.toBeNull();
  });
});
