import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Crag } from '../../../models/crag';
import { ActivatedRoute, Router } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RulesViewMetaComponent } from '../../shared/components/rules-view-meta/rules-view-meta.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';

/**
 * Component that shows the rules of a crag.
 */
@Component({
  selector: 'lc-crag-rules',
  imports: [SanitizeHtmlPipe, RulesViewMetaComponent, HlmSkeleton],
  templateUrl: './crag-rules.component.html',
  styleUrl: './crag-rules.component.scss',
})
export class CragRulesComponent implements OnInit {
  public readonly crag = signal<Crag | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cragsService = inject(CragsService);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.crag.set(null);
        const cragSlug = params.get('crag-slug');
        this.cragsService.getCrag(cragSlug).subscribe((crag) => {
          this.crag.set(crag);
          if (!crag.rules) {
            this.router.navigate(['../'], { relativeTo: this.route });
          }
        });
      });
  }
}
