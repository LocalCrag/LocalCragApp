import { ApplicationInitStatus, Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import {
  ClosureSchedule,
  ClosureScheduleType,
} from '../../../../models/closure-schedule';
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

  it('does not emit a schedule again when it is edited before the form is saved', async () => {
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
    const dialog = fixture.componentInstance.dialog();
    const emitted: ClosureSchedule[] = [];
    dialog.newSchedule.subscribe((schedule) => emitted.push(schedule));

    dialog.open();
    dialog.scheduleForm.patchValue({
      scheduleType: ClosureScheduleType.PERMANENT,
    });
    dialog.save();
    await fixture.whenStable();
    expect(emitted.length).toBe(1);
    const added = emitted[0];
    expect(added.id).toBeFalsy();

    // The parent list opens the unsaved schedule for editing.
    dialog.open(added);
    dialog.save();
    await fixture.whenStable();

    expect(emitted).toEqual([added]);
    expect(dialog.isOpen()).toBe(false);
  });
});
