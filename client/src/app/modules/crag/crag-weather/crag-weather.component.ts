import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CondicasterComponent } from '../../weather/condicaster/condicaster.component';

@Component({
  selector: 'lc-crag-weather',
  imports: [CondicasterComponent],
  templateUrl: './crag-weather.component.html',
  styleUrl: './crag-weather.component.scss',
})
export class CragWeatherComponent implements OnInit {
  public readonly cragSlug = signal<string | null>(null);
  public readonly weatherLink = signal<string[]>([]);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.cragSlug.set(params.get('crag-slug'));
        this.weatherLink.set(['/topo', this.cragSlug(), 'weather']);
      });
  }
}
