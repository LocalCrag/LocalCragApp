import { Component, ViewEncapsulation, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo, lucideNavigation } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { MapMarkerProperties } from '../../../models/map-marker';

import { TranslocoDirective } from '@jsverse/transloco';
import { Feature, Geometry } from 'geojson';
import { Router } from '@angular/router';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { openExternalUrl } from '../../../utility/open-external-url';

@Component({
  selector: 'lc-map-item-info-dialog',
  imports: [...HlmDialogImports, HlmButton, NgIcon, TranslocoDirective],
  providers: [provideIcons({ lucideInfo, lucideNavigation })],
  templateUrl: './map-item-info-dialog.component.html',
  styleUrl: './map-item-info-dialog.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class MapItemInfoDialogComponent {
  public isOpen = signal(false);
  public feature = signal<Feature<Geometry, MapMarkerProperties> | undefined>(
    undefined,
  );

  private router = inject(Router);

  public open(feature: Feature<Geometry, MapMarkerProperties>) {
    this.feature.set(feature);
    this.isOpen.set(true);
  }

  public openItem() {
    const feature = this.feature();
    if (!feature) {
      return;
    }
    if (feature.properties.crag) {
      this.router.navigate(['/topo', feature.properties.crag.slug]);
    }
    if (feature.properties.sector) {
      this.router.navigate([
        '/topo',
        feature.properties.sector.crag.slug,
        feature.properties.sector.slug,
      ]);
    }
    if (feature.properties.area) {
      this.router.navigate([
        '/topo',
        feature.properties.area.sector.crag.slug,
        feature.properties.area.sector.slug,
        feature.properties.area.slug,
      ]);
    }
    if (feature.properties.topoImage) {
      this.router.navigate(
        [
          '/topo',
          feature.properties.topoImage.area.sector.crag.slug,
          feature.properties.topoImage.area.sector.slug,
          feature.properties.topoImage.area.slug,
          'topo-images',
        ],
        { fragment: feature.properties.topoImage.id },
      );
    }
  }

  public navigateToItem() {
    const coordinates = (this.feature()?.geometry as any).coordinates;
    openExternalUrl(
      `https://maps.google.com/?q=${coordinates[1]},${coordinates[0]}`,
    );
  }

  public getCanOpenFeature() {
    return (
      this.feature()?.properties &&
      (this.feature().properties.type === MapMarkerType.CRAG ||
        this.feature().properties.type === MapMarkerType.SECTOR ||
        this.feature().properties.type === MapMarkerType.AREA ||
        this.feature().properties.type === MapMarkerType.TOPO_IMAGE)
    );
  }
}
