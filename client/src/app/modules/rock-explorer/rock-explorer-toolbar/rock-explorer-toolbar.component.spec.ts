import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { User } from '../../../models/user';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { RockExplorerUiService } from '../rock-explorer-ui.service';
import { RockExplorerToolbarComponent } from './rock-explorer-toolbar.component';

describe('RockExplorerToolbarComponent', () => {
  let fixture: ComponentFixture<RockExplorerToolbarComponent>;
  let component: RockExplorerToolbarComponent;
  let ui: RockExplorerUiService;
  let searchCreators: Mock;
  let filters: Mock;

  const creator = Object.assign(new User(), {
    id: 'user-1',
    fullname: 'Ada Lovelace',
  });

  function createdByInput(): HTMLInputElement {
    const inputs = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLInputElement>('input[hlmInput]');
    expect(inputs).toHaveLength(1);
    return inputs[0];
  }

  function type(value: string): void {
    const input = createdByInput();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    searchCreators = vi.fn(() => of([creator]));
    await TestBed.configureTestingModule({
      imports: [
        RockExplorerToolbarComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore(),
        RockExplorerUiService,
        { provide: RockExplorerService, useValue: { searchCreators } },
      ],
    }).compileComponents();
    ui = TestBed.inject(RockExplorerUiService);
    filters = vi.fn();
    ui.commands$.subscribe((action) => {
      if (action.type === 'filtersChange') {
        filters(action.filters.createdById);
      }
    });
    ui.showFilters.set(true);
    fixture = TestBed.createComponent(RockExplorerToolbarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the selected creator in the created-by input', () => {
    type('ada');
    expect(searchCreators).toHaveBeenCalledWith('ada');

    component.selectCreatedBy(creator);
    fixture.detectChanges();

    expect(createdByInput().value).toBe('Ada Lovelace');
    expect(filters).toHaveBeenLastCalledWith('user-1');
  });

  it('empties the created-by input when the filters are cleared', () => {
    type('ada');
    component.selectCreatedBy(creator);
    fixture.detectChanges();

    component.clearFilters();
    fixture.detectChanges();

    expect(createdByInput().value).toBe('');
    expect(filters).toHaveBeenLastCalledWith(undefined);
  });

  it('drops the creator filter when the text of the input is changed', () => {
    type('ada');
    component.selectCreatedBy(creator);
    fixture.detectChanges();

    type('');

    expect(filters).toHaveBeenLastCalledWith(undefined);
    expect(component.hasActiveFilters).toBe(false);
  });
});
