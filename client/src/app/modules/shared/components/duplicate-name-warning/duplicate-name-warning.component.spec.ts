import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Subject } from 'rxjs';
import { Crag } from '../../../../models/crag';
import { Line } from '../../../../models/line';
import { DuplicateNameWarningComponent } from './duplicate-name-warning.component';

function line(slug: string): Line {
  return {
    slug,
    name: 'Grüße aus Glees',
    routerLink: `/lines/${slug}`,
  } as Line;
}

describe('DuplicateNameWarningComponent', () => {
  let fixture: ComponentFixture<DuplicateNameWarningComponent>;
  let component: DuplicateNameWarningComponent;
  let results: Subject<Line[]>;
  let name: FormControl<string>;

  beforeEach(async () => {
    vi.useFakeTimers();
    results = new Subject<Line[]>();
    name = new FormControl('', { nonNullable: true });

    await TestBed.configureTestingModule({
      imports: [DuplicateNameWarningComponent],
    })
      .overrideComponent(DuplicateNameWarningComponent, {
        set: { template: '', imports: [] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(DuplicateNameWarningComponent);
    component = fixture.componentInstance;
    component.nameControl = name;
    component.entityType = 'line';
    component.findByName = () => results.asObservable();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function emitMatches(matches: Line[]): void {
    fixture.detectChanges();
    name.setValue('Grüße aus Glees');
    vi.advanceTimersByTime(300);
    results.next(matches);
  }

  it('keeps a long duplicate list collapsed until it is expanded', () => {
    emitMatches(
      Array.from({ length: 50 }, (_, index) => line(`line-${index}`)),
    );

    expect(component.visibleMatches().map((match) => match.slug)).toEqual([
      'line-0',
      'line-1',
      'line-2',
    ]);
    expect(component.hiddenCount()).toBe(47);

    component.toggleExpanded();

    expect(component.visibleMatches()).toHaveLength(50);
    expect(component.hiddenCount()).toBe(0);
  });

  it('shows every match when the list is already short', () => {
    emitMatches([line('a'), line('b')]);

    expect(component.visibleMatches()).toHaveLength(2);
    expect(component.hiddenCount()).toBe(0);
  });

  it('collapses again when a different set of duplicates arrives', () => {
    emitMatches(Array.from({ length: 5 }, (_, index) => line(`line-${index}`)));
    component.toggleExpanded();
    expect(component.expanded()).toBe(true);

    results.next(
      Array.from({ length: 6 }, (_, index) => line(`other-${index}`)),
    );

    expect(component.expanded()).toBe(false);
    expect(component.visibleMatches()).toHaveLength(3);
  });
});

describe('DuplicateNameWarningComponent template', () => {
  let fixture: ComponentFixture<DuplicateNameWarningComponent>;
  let results: Subject<Crag[]>;
  let name: FormControl<string>;

  beforeEach(async () => {
    vi.useFakeTimers();
    results = new Subject<Crag[]>();
    name = new FormControl('', { nonNullable: true });

    await TestBed.configureTestingModule({
      imports: [
        DuplicateNameWarningComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'duplicateNameWarning.cragMessage':
                'A crag with this name already exists:',
              'duplicateNameWarning.showMore': 'Show {{count}} more',
              'duplicateNameWarning.showLess': 'Show less',
            },
          },
          translocoConfig: {
            availableLangs: ['en'],
            defaultLang: 'en',
          },
        }),
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    fixture = TestBed.createComponent(DuplicateNameWarningComponent);
    fixture.componentInstance.nameControl = name;
    fixture.componentInstance.entityType = 'crag';
    fixture.componentInstance.findByName = () => results.asObservable();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function showMatches(matches: Crag[]): void {
    fixture.detectChanges();
    name.setValue('Glees');
    vi.advanceTimersByTime(300);
    results.next(matches);
    fixture.detectChanges();
  }

  function crag(slug: string): Crag {
    return { slug, name: 'Glees', routerLink: `/crags/${slug}` } as Crag;
  }

  it('renders a short preview and expands the rest in place', () => {
    showMatches(
      Array.from({ length: 50 }, (_, index) => crag(`crag-${index}`)),
    );

    const host: HTMLElement = fixture.nativeElement;
    const items = host.querySelectorAll(
      '[data-cy="duplicate-name-warning-list"] li',
    );
    const list = host.querySelector('[data-cy="duplicate-name-warning-list"]');
    const toggle = host.querySelector(
      '[data-cy="duplicate-name-warning-toggle"]',
    );

    expect(host.textContent).toContain('A crag with this name already exists:');
    expect(items).toHaveLength(3);
    expect(list?.classList.contains('max-h-40')).toBe(true);
    expect(list?.classList.contains('overflow-y-auto')).toBe(true);
    expect(toggle?.textContent).toContain('Show 47 more');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');

    toggle?.dispatchEvent(new Event('click'));
    fixture.detectChanges();

    expect(
      host.querySelectorAll('[data-cy="duplicate-name-warning-list"] li'),
    ).toHaveLength(50);
    expect(
      host.querySelector('[data-cy="duplicate-name-warning-toggle"]')
        ?.textContent,
    ).toContain('Show less');
    expect(
      host
        .querySelector('[data-cy="duplicate-name-warning-toggle"]')
        ?.getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('shows every match and no toggle when there are only a few', () => {
    showMatches([crag('a'), crag('b')]);

    const host: HTMLElement = fixture.nativeElement;
    expect(
      host.querySelectorAll('[data-cy="duplicate-name-warning-list"] li'),
    ).toHaveLength(2);
    expect(
      host.querySelector('[data-cy="duplicate-name-warning-toggle"]'),
    ).toBe(null);
  });
});
