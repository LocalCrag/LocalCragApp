import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideLoader2,
  lucideMapPin,
  lucideSearch,
} from '@ng-icons/lucide';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { BrnDialogRef, injectBrnDialogContext } from '@spartan-ng/brain/dialog';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmSeparator } from '@spartan-ng/helm/separator';
import {
  Subject,
  catchError,
  debounceTime,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { Coordinates } from '../../../../interfaces/coordinates.interface';
import { GeocodingService } from '../../../../services/core/geocoding.service';
import {
  CondicasterCragHit,
  CondicasterService,
} from '../../../../services/crud/condicaster.service';
import { GeocodePlace } from '../../../../utility/geo/geocode-places';
import { parseCoordinatesInput } from '../../../../utility/geo/parse-coordinates';

/**
 * Keys built at runtime, listed for transloco-keys-manager:
 * t(condicaster.search.placeFailed)
 * t(condicaster.search.noPlaces)
 * t(condicaster.search.noCrags)
 * t(condicaster.search.rateLimited)
 * t(condicaster.search.failed)
 */
@Component({
  selector: 'lc-condicaster-crag-search',
  templateUrl: './condicaster-crag-search.component.html',
  styleUrl: './condicaster-crag-search.component.scss',
  providers: [
    provideIcons({
      lucideArrowLeft,
      lucideLoader2,
      lucideMapPin,
      lucideSearch,
    }),
  ],
  imports: [
    FormsModule,
    TranslocoDirective,
    HlmButton,
    HlmInputGroupImports,
    HlmSeparator,
    NgIcon,
  ],
})
export class CondicasterCragSearchComponent implements AfterViewInit {
  @ViewChild('queryInput') private queryInput?: ElementRef<HTMLInputElement>;

  protected query = '';
  protected readonly places = signal<GeocodePlace[]>([]);
  protected readonly crags = signal<CondicasterCragHit[]>([]);
  protected readonly searchingPlaces = signal(false);
  protected readonly searchingCrags = signal(false);
  protected readonly errorKey = signal('');
  protected searchedLabel = '';
  protected step: 'place' | 'crags' = 'place';
  private searchGeneration = 0;

  private context = injectBrnDialogContext<{
    coordinates: Coordinates | null;
  }>();
  private dialogRef = inject(BrnDialogRef);
  private geocoding = inject(GeocodingService);
  private condicaster = inject(CondicasterService);
  private transloco = inject(TranslocoService);
  private destroyRef = inject(DestroyRef);
  private queryUpdate = new Subject<string>();

  constructor() {
    this.queryUpdate
      .pipe(
        // No distinctUntilChanged here: typing and returning to the searched
        // query within the debounce must search again, because the input
        // handler already switched the spinner on and cleared the message.
        debounceTime(350),
        tap((query) => {
          if (!query.trim() || parseCoordinatesInput(query)) {
            this.searchingPlaces.set(false);
            this.places.set([]);
          }
        }),
        switchMap((query) => {
          const generation = ++this.searchGeneration;
          const trimmed = query.trim();
          if (
            this.step !== 'place' ||
            !trimmed ||
            parseCoordinatesInput(trimmed)
          ) {
            return of({
              generation,
              places: [] as GeocodePlace[],
              failed: false,
              skipped: true,
            });
          }
          this.searchingPlaces.set(true);
          this.places.set([]);
          this.errorKey.set('');
          return this.geocoding
            .search(trimmed, {
              limit: 6,
              language: this.transloco.getActiveLang(),
            })
            .pipe(
              map((places) => ({
                generation,
                places,
                failed: false,
                skipped: false,
              })),
              catchError(() =>
                of({
                  generation,
                  places: [] as GeocodePlace[],
                  failed: true,
                  skipped: false,
                }),
              ),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        if (
          result.generation !== this.searchGeneration ||
          this.step !== 'place'
        ) {
          return;
        }
        this.searchingPlaces.set(false);
        if (!result.skipped) {
          this.places.set(result.places);
          this.errorKey.set(
            result.failed
              ? 'condicaster.search.placeFailed'
              : result.places.length === 0
                ? 'condicaster.search.noPlaces'
                : '',
          );
        }
      });
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.queryInput?.nativeElement.focus());
  }

  protected spotCoordinates(): Coordinates | null {
    return this.context.coordinates ?? null;
  }

  protected onQueryChange(value: string): void {
    this.query = value;
    this.errorKey.set('');
    const trimmed = value.trim();
    const willSearch = trimmed.length > 0 && !parseCoordinatesInput(trimmed);
    this.searchingPlaces.set(willSearch);
    if (!willSearch) {
      this.places.set([]);
    }
    this.queryUpdate.next(value);
  }

  protected coordinatesFromQuery(): Coordinates | null {
    return parseCoordinatesInput(this.query);
  }

  protected searchAtFromQuery(coordinates: Coordinates): void {
    this.searchAt(coordinates, this.query.trim());
  }

  protected submit(): void {
    if (this.step !== 'place' || this.searchingPlaces()) {
      return;
    }
    const parsed = parseCoordinatesInput(this.query);
    if (parsed) {
      this.searchAtFromQuery(parsed);
      return;
    }
    if (this.places().length > 0) {
      this.selectPlace(this.places()[0]);
    }
  }

  protected searchNearSpot(): void {
    const spot = this.spotCoordinates();
    if (!spot) {
      return;
    }
    this.searchAt(spot, `${spot.lat}, ${spot.lng}`);
  }

  protected back(): void {
    this.searchGeneration++;
    this.step = 'place';
    this.crags.set([]);
    this.searchingCrags.set(false);
    this.errorKey.set('');
    setTimeout(() => this.queryInput?.nativeElement.focus());
  }

  protected selectPlace(place: GeocodePlace): void {
    this.searchAt(place.coordinates, place.label);
  }

  protected selectCrag(crag: CondicasterCragHit): void {
    this.dialogRef.close(crag);
  }

  private searchAt(coordinates: Coordinates, label: string): void {
    const generation = ++this.searchGeneration;
    this.step = 'crags';
    this.searchingCrags.set(true);
    this.errorKey.set('');
    this.crags.set([]);
    this.searchedLabel = label;
    this.condicaster
      .searchCrags(coordinates.lat, coordinates.lng)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (crags) => {
          if (generation !== this.searchGeneration) {
            return;
          }
          this.searchingCrags.set(false);
          this.crags.set(crags);
          if (crags.length === 0) {
            this.errorKey.set('condicaster.search.noCrags');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (generation !== this.searchGeneration) {
            return;
          }
          this.searchingCrags.set(false);
          this.errorKey.set(
            error.status === 429
              ? 'condicaster.search.rateLimited'
              : 'condicaster.search.failed',
          );
        },
      });
  }
}
