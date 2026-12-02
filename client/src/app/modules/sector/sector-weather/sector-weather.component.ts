import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CondicasterComponent } from '../../weather/condicaster/condicaster.component';

@Component({
  selector: 'lc-sector-weather',
  imports: [CondicasterComponent],
  templateUrl: './sector-weather.component.html',
  styleUrl: './sector-weather.component.scss',
})
export class SectorWeatherComponent implements OnInit {
  public readonly sectorSlug = signal<string | null>(null);
  public readonly weatherLink = signal<string[]>([]);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.sectorSlug.set(params.get('sector-slug'));
        const cragSlug = this.param('crag-slug');
        this.weatherLink.set(['/topo', cragSlug, this.sectorSlug(), 'weather']);
      });
  }

  private param(name: string): string {
    let route: ActivatedRoute | null = this.route;
    while (route) {
      const value = route.snapshot.paramMap.get(name);
      if (value) {
        return value;
      }
      route = route.parent;
    }
    return null;
  }
}
