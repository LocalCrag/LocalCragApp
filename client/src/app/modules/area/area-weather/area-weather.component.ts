import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CondicasterComponent } from '../../weather/condicaster/condicaster.component';

@Component({
  selector: 'lc-area-weather',
  imports: [CondicasterComponent],
  templateUrl: './area-weather.component.html',
  styleUrl: './area-weather.component.scss',
})
export class AreaWeatherComponent implements OnInit {
  public readonly areaSlug = signal<string | null>(null);
  public readonly weatherLink = signal<string[]>([]);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.areaSlug.set(params.get('area-slug'));
        this.weatherLink.set([
          '/topo',
          this.param('crag-slug'),
          this.param('sector-slug'),
          this.areaSlug(),
          'weather',
        ]);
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
