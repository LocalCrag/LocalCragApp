import { Component, OnInit, inject, signal } from '@angular/core';
import { Region } from '../../../models/region';
import { RegionService } from '../../../services/crud/region.service';
import { ActivatedRoute, Router } from '@angular/router';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { RulesViewMetaComponent } from '../../shared/components/rules-view-meta/rules-view-meta.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';

/**
 * Component that displays region rules.
 */
@Component({
  selector: 'lc-region-rules',
  imports: [SanitizeHtmlPipe, RulesViewMetaComponent, HlmSkeleton],
  templateUrl: './region-rules.component.html',
  styleUrl: './region-rules.component.scss',
})
export class RegionRulesComponent implements OnInit {
  public readonly region = signal<Region | null>(null);

  private regionsService = inject(RegionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  ngOnInit() {
    this.region.set(null);
    this.regionsService.getRegion().subscribe((region) => {
      this.region.set(region);
      if (!region.rules) {
        this.router.navigate(['../'], { relativeTo: this.route });
      }
    });
  }
}
