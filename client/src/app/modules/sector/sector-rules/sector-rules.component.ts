import { Component, OnInit, inject, signal } from '@angular/core';
import { Sector } from '../../../models/sector';
import { ActivatedRoute, Router } from '@angular/router';
import { SectorsService } from '../../../services/crud/sectors.service';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { RulesViewMetaComponent } from '../../shared/components/rules-view-meta/rules-view-meta.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

/**
 * Component that displays sector rules.
 */
@Component({
  selector: 'lc-sector-rules',
  imports: [
    SanitizeHtmlPipe,
    RulesViewMetaComponent,
    HlmSkeleton,
    LoadErrorComponent,
  ],
  templateUrl: './sector-rules.component.html',
  styleUrl: './sector-rules.component.scss',
})
export class SectorRulesComponent implements OnInit {
  public readonly sector = signal<Sector | null>(null);
  /** The sector request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sectorsService = inject(SectorsService);

  ngOnInit() {
    this.loadSector();
  }

  /** Loads the sector of the route. Also the retry after a failed load. */
  loadSector() {
    const sectorSlug =
      this.route.parent.parent.snapshot.paramMap.get('sector-slug');
    this.loadFailed.set(false);
    this.sectorsService
      .getSector(sectorSlug)
      .pipe(
        // A deleted sector, a stale link or a hidden secret sector is an expected
        // answer, so it opens the not-found page instead of an unhandled error.
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe((sector) => {
        this.sector.set(sector);
        if (!sector.rules) {
          this.router.navigate(['../'], { relativeTo: this.route });
        }
      });
  }
}
