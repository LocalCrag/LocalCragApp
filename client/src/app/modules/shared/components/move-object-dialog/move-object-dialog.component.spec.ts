import { ApplicationInitStatus, Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Line } from '../../../../models/line';
import { AreasService } from '../../../../services/crud/areas.service';
import { LinesService } from '../../../../services/crud/lines.service';
import { SearchService } from '../../../../services/crud/search.service';
import { SectorsService } from '../../../../services/crud/sectors.service';
import { TopoImagesService } from '../../../../services/crud/topo-images.service';
import { MoveObjectDialogComponent } from './move-object-dialog.component';

// Opens the dialog the way the entity forms do: from the parent's own button.
@Component({
  imports: [MoveObjectDialogComponent],
  template: `
    <button type="button" (click)="open()">move</button>
    <lc-move-object-dialog />
  `,
})
class HostComponent {
  readonly dialog = viewChild.required(MoveObjectDialogComponent);

  open() {
    const line = new Line();
    line.slug = 'some-line';
    this.dialog().open(line, 'area-1');
  }
}

describe('MoveObjectDialogComponent', () => {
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
        provideMockStore(),
        { provide: SearchService, useValue: {} },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: LinesService, useValue: {} },
        { provide: TopoImagesService, useValue: {} },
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
