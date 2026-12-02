import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Crag } from '../../../models/crag';
import { ActivatedRoute } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';

import { RankingListComponent } from '../../ranking/ranking-list/ranking-list.component';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'lc-crag-ranking',
  imports: [RankingListComponent],
  templateUrl: './crag-ranking.component.html',
  styleUrl: './crag-ranking.component.scss',
})
export class CragRankingComponent implements OnInit {
  public readonly crag = signal<Crag | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private cragsService = inject(CragsService);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.crag.set(null);
        const cragSlug = params.get('crag-slug');
        this.cragsService.getCrag(cragSlug).subscribe((crag) => {
          this.crag.set(crag);
        });
      });
  }
}
