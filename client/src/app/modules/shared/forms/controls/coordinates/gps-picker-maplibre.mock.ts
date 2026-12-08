type Handler = (event?: unknown) => void;

export class FakeSource {
  constructor(public data: unknown) {}

  setData(data: unknown) {
    this.data = data;
  }
}

/** Stand-in for MapLibre so the GPS picker can be exercised without WebGL. */
export class FakeMap {
  static instances: FakeMap[] = [];

  handlers = new Map<string, Handler[]>();
  sources = new Map<string, FakeSource>();
  layers: string[] = [];
  removed = false;

  constructor(
    public options: {
      container: HTMLElement;
      style: string;
      center: [number, number];
    },
  ) {
    FakeMap.instances.push(this);
  }

  on(type: string, handler: Handler) {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
    return this;
  }

  remove() {
    this.removed = true;
  }

  resize() {}

  getCanvas() {
    return { style: {} as CSSStyleDeclaration };
  }

  addSource(id: string, spec: { data?: unknown }) {
    this.sources.set(id, new FakeSource(spec.data));
  }

  getSource(id: string) {
    return this.sources.get(id);
  }

  addLayer(layer: { id: string }) {
    this.layers.push(layer.id);
  }

  fitCount = 0;
  panCount = 0;

  fitBounds() {
    this.fitCount += 1;
  }

  getBounds() {
    return { contains: () => true };
  }

  panTo() {
    this.panCount += 1;
  }

  jumpTo() {}

  project() {
    return { x: 100, y: 40 };
  }

  getContainer() {
    return { clientHeight: 256 };
  }

  emit(type: string, event?: unknown) {
    for (const handler of this.handlers.get(type) ?? []) {
      handler(event);
    }
  }
}

export class FakeMarker {
  static instances: FakeMarker[] = [];

  handlers = new Map<string, Handler[]>();
  lng = 0;
  lat = 0;
  draggable = true;
  color?: string;
  opacity?: string;
  removed = false;
  readonly element = document.createElement('div');

  constructor(options?: {
    draggable?: boolean;
    color?: string;
    opacity?: string;
  }) {
    this.draggable = options?.draggable ?? true;
    this.color = options?.color;
    this.opacity = options?.opacity;
    FakeMarker.instances.push(this);
  }

  getElement() {
    return this.element;
  }

  setLngLat(lngLat: [number, number] | { lng: number; lat: number }) {
    if (Array.isArray(lngLat)) {
      this.lng = lngLat[0];
      this.lat = lngLat[1];
    } else {
      this.lng = lngLat.lng;
      this.lat = lngLat.lat;
    }
    return this;
  }

  addTo() {
    return this;
  }

  remove() {
    this.removed = true;
  }

  getLngLat() {
    return { lng: this.lng, lat: this.lat };
  }

  on(type: string, handler: Handler) {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
    return this;
  }

  setDraggable(draggable: boolean) {
    this.draggable = draggable;
  }

  emit(type: string) {
    for (const handler of this.handlers.get(type) ?? []) {
      handler();
    }
  }
}

export class FakePopup {
  static instances: FakePopup[] = [];

  html = '';
  content: Node | null = null;
  added = false;
  readonly element = document.createElement('div');

  constructor(_options?: unknown) {
    FakePopup.instances.push(this);
  }

  setLngLat(_lngLat: [number, number]) {
    return this;
  }

  setHTML(html: string) {
    this.html = html;
    return this;
  }

  setDOMContent(element: Node) {
    this.content = element;
    this.element.appendChild(element);
    return this;
  }

  addTo() {
    this.added = true;
    return this;
  }

  remove() {
    this.added = false;
    return this;
  }

  getElement() {
    return this.element;
  }
}
