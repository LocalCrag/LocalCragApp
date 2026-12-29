import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { of } from 'rxjs';
import { ClipboardService } from '../../../../services/core/clipboard.service';
import { LanguageService } from '../../../../services/core/language.service';
import { CoordinatesButtonComponent } from './coordinates-button.component';

describe('CoordinatesButtonComponent', () => {
  let component: CoordinatesButtonComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CoordinatesButtonComponent],
      providers: [
        { provide: ClipboardService, useValue: {} },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: LanguageService, useValue: { renderedLanguage$: of() } },
      ],
    })
      .overrideComponent(CoordinatesButtonComponent, {
        set: { template: '', imports: [] },
      })
      .compileComponents();

    component = TestBed.createComponent(
      CoordinatesButtonComponent,
    ).componentInstance;
    component.coordinates = { lat: 50.2, lng: 7.1 };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens Google Maps without giving it a handle on this window', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    component.openCoordinates();

    expect(open).toHaveBeenCalledWith(
      'https://maps.google.com/?q=50.2,7.1',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
