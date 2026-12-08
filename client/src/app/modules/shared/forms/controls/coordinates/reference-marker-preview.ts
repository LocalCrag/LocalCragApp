import {
  ComponentRef,
  createComponent,
  EnvironmentInjector,
} from '@angular/core';
import { Map as MaplibreMap, Popup } from 'maplibre-gl';
import { CoordinatesReferenceMarker } from './coordinates-reference-marker';
import { ReferenceMarkerPreviewComponent } from './reference-marker-preview.component';

/** Hover preview for another marker on the coordinate picker. */
export class ReferenceMarkerPreview {
  private static readonly HIDE_DELAY_MS = 150;

  private popup: Popup | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private popupBound = false;
  private anchor: 'top' | 'bottom' | null = null;
  private withImage = false;
  private content: ComponentRef<ReferenceMarkerPreviewComponent> | null = null;

  constructor(private environmentInjector: EnvironmentInjector) {}

  show(
    map: MaplibreMap,
    point: CoordinatesReferenceMarker,
    fallbackLabel: string,
  ): void {
    this.clearHideTimer();
    const label = point.title || fallbackLabel;
    if (!point.imageUrl && !label) {
      this.remove();
      return;
    }
    const preview = this.ensureContent();
    preview.instance.title = label;
    preview.instance.imageUrl = point.imageUrl ?? null;
    preview.changeDetectorRef.detectChanges();
    const pixel = map.project([point.lng, point.lat]);
    const spaceBelow = map.getContainer().clientHeight - pixel.y;
    const withImage = !!point.imageUrl;
    const anchor = spaceBelow >= (withImage ? 140 : 40) ? 'top' : 'bottom';
    if (!this.popup || this.anchor !== anchor || this.withImage !== withImage) {
      this.popup?.remove();
      this.popup = new Popup({
        closeButton: false,
        closeOnClick: false,
        anchor,
        offset: withImage ? 16 : 12,
        maxWidth: '240px',
        className: 'coordinates-reference-popup',
      });
      this.popupBound = false;
      this.anchor = anchor;
      this.withImage = withImage;
    }
    this.popup
      .setLngLat([point.lng, point.lat])
      .setDOMContent(preview.location.nativeElement)
      .addTo(map);
    if (!this.popupBound) {
      const element = this.popup.getElement();
      element.addEventListener('mouseenter', () => this.clearHideTimer());
      element.addEventListener('mouseleave', () => this.scheduleHide());
      this.popupBound = true;
    }
  }

  scheduleHide(): void {
    if (this.hideTimer != null) {
      return;
    }
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.popup?.remove();
    }, ReferenceMarkerPreview.HIDE_DELAY_MS);
  }

  destroy(): void {
    this.clearHideTimer();
    this.popupBound = false;
    this.anchor = null;
    this.withImage = false;
    this.popup?.remove();
    this.popup = null;
    this.content?.destroy();
    this.content = null;
  }

  private ensureContent(): ComponentRef<ReferenceMarkerPreviewComponent> {
    if (!this.content) {
      this.content = createComponent(ReferenceMarkerPreviewComponent, {
        environmentInjector: this.environmentInjector,
      });
    }
    return this.content;
  }

  private remove(): void {
    this.popup?.remove();
  }

  private clearHideTimer(): void {
    if (this.hideTimer == null) {
      return;
    }
    clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }
}
