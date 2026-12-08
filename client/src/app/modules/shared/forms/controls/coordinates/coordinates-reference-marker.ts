/** Another place already on the map, shown faded beside the pin being edited. */
export interface CoordinatesReferenceMarker {
  id: string;
  lat: number;
  lng: number;
  /** Thumbnail for topo images. Omitted for crags, sectors, and other markers. */
  imageUrl?: string;
  title: string;
}
