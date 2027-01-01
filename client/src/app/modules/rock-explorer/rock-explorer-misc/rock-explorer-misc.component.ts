import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import {
  RockExplorerParkingSite,
  RockExplorerPath,
  cloneParkingSites,
  clonePaths,
  newParkingSiteId,
  newPathId,
  parkingSiteCoordinates,
} from '../../../models/rock-explorer-misc';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { CoordinatesComponent } from '../../shared/forms/controls/coordinates/coordinates.component';
import { toast } from '@spartan-ng/brain/sonner';
import { MenuItem } from '../../shared/models/menu-item';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideCheck,
  lucideEye,
  lucideInfo,
  lucideMapPin,
  lucidePencil,
  lucidePlus,
  lucideTrash2,
  lucideUndo2,
} from '@ng-icons/lucide';

import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { lucideNameFromPrimeIcon } from '../../shared/utils/prime-icon';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';

@Component({
  providers: [
    provideIcons({
      lucideCheck,
      lucideEye,
      lucideInfo,
      lucideMapPin,
      lucidePencil,
      lucidePlus,
      lucideTrash2,
      lucideUndo2,
    }),
  ],
  selector: 'lc-rock-explorer-misc',
  imports: [
    ...HlmDropdownMenuImports,
    FormsModule,
    CoordinatesComponent,
    TranslocoDirective,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmInput,
    HlmTextarea,
    ...HlmDialogImports,
    NgIcon,
  ],
  templateUrl: './rock-explorer-misc.component.html',
  styleUrl: './rock-explorer-misc.component.scss',
})
export class RockExplorerMiscComponent implements OnChanges {
  private confirmDialog = inject(ConfirmDialogService);
  readonly menuIcon = lucideNameFromPrimeIcon;

  @Input({ required: true }) object!: RockExplorerFeature;
  @Output() editModeChange = new EventEmitter<boolean>();
  @Output() mapPickChange = new EventEmitter<boolean>();
  @Output() pathDrawChange = new EventEmitter<boolean>();
  /** Draft geometry only — parent should update the draft map layer, not all overlays. */
  @Output() pathDraftChange = new EventEmitter<void>();
  @Output() previewChange = new EventEmitter<void>();
  @Output() saved = new EventEmitter<RockExplorerFeature>();
  @Output() focusCoordinates = new EventEmitter<Coordinates>();
  @Output() focusPathGeometry = new EventEmitter<Position[]>();
  @Output() countChange = new EventEmitter<number>();

  public editMode = signal(false);
  public saving = signal(false);
  public parkingSites = signal<RockExplorerParkingSite[]>([]);
  public paths = signal<RockExplorerPath[]>([]);
  public pickingParkingId = signal<string | null>(null);
  public drawingPathId = signal<string | null>(null);
  public pathDraftVertices = signal<Position[]>([]);
  /** Vertex selected for deletion while editing a path. */
  public selectedPathVertexIndex = signal<number | null>(null);
  public parkingMenuItems: MenuItem[] = [];
  public coordinatesDialogVisible = false;
  public coordinatesDialogValue: Coordinates | null = null;

  private parkingSnapshot: RockExplorerParkingSite[] = [];
  private pathsSnapshot: RockExplorerPath[] = [];
  private coordinatesDialogParkingId: string | null = null;
  private destroyRef = inject(DestroyRef);
  private rockExplorerService = inject(RockExplorerService);
  private transloco = inject(TranslocoService);
  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['object'] || !this.object) {
      return;
    }
    this.syncFromObject();
    if (this.editMode()) {
      this.cancelMapInteractions();
      this.setEditMode(false);
    }
  }

  setEditMode(enabled: boolean): void {
    this.editMode.set(enabled);
    if (enabled) {
      this.snapshotEditState();
    } else {
      this.cancelMapInteractions();
      this.closeCoordinatesDialog();
    }
    this.editModeChange.emit(enabled);
    this.previewChange.emit();
  }

  cancelEdit(): void {
    this.parkingSites.set(cloneParkingSites(this.parkingSnapshot));
    this.paths.set(clonePaths(this.pathsSnapshot));
    this.emitCountChange();
    this.setEditMode(false);
  }

  saveAll(): void {
    if (this.saving() || !this.object?.id) {
      return;
    }
    if (this.drawingPathId()) {
      this.finishPathDraw();
      if (this.drawingPathId()) {
        toast.warning(
          this.transloco.translate(marker('rockExplorer.pathNeedsVertices')),
        );
        return;
      }
    }
    this.cancelMapPick();

    const incompleteParking = this.parkingSites().some(
      (site) => site.lat == null || site.lng == null,
    );
    if (incompleteParking) {
      toast.warning(
        this.transloco.translate(
          marker('rockExplorer.parkingNeedsCoordinates'),
        ),
      );
      return;
    }
    const incompletePaths = this.paths().some(
      (path) => (path.geometry?.coordinates?.length ?? 0) < 2,
    );
    if (incompletePaths) {
      toast.warning(
        this.transloco.translate(marker('rockExplorer.pathNeedsVertices')),
      );
      return;
    }

    this.saving.set(true);

    const payload = RockExplorerFeature.deserialize(
      RockExplorerFeature.serialize(this.object),
    );
    payload.id = this.object.id;
    // Serialized tags carry only ids; keep the loaded links so they can be sent again.
    payload.topoLinks = this.object.topoLinks ?? [];
    payload.parkingSites = cloneParkingSites(this.parkingSites()).map(
      (site) => ({
        ...site,
        lat: site.lat as number,
        lng: site.lng as number,
      }),
    );
    payload.paths = clonePaths(this.paths());

    this.rockExplorerService
      .updateFeature(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.object.parkingSites = cloneParkingSites(updated.parkingSites);
          this.object.paths = clonePaths(updated.paths);
          this.parkingSites.set(cloneParkingSites(updated.parkingSites));
          this.paths.set(clonePaths(updated.paths));
          this.saving.set(false);
          this.setEditMode(false);
          this.saved.emit(updated);
          this.emitCountChange();
          this.previewChange.emit();
        },
        error: () => {
          this.saving.set(false);
          toast.error(
            this.transloco.translate(marker('rockExplorer.miscSaveError')),
          );
        },
      });
  }

  addParkingSite(): void {
    this.parkingSites.set([
      ...this.parkingSites(),
      {
        id: newParkingSiteId(),
        lat: null,
        lng: null,
        title: null,
        description: null,
      },
    ]);
    this.emitCountChange();
    this.previewChange.emit();
  }

  parkingHasCoordinates(site: RockExplorerParkingSite): boolean {
    return site.lat != null && site.lng != null;
  }

  setParkingCoordinates(
    site: RockExplorerParkingSite,
    coordinates: Coordinates | null,
    silent = false,
  ): void {
    if (!coordinates) {
      return;
    }
    site.lat = coordinates.lat;
    site.lng = coordinates.lng;
    if (!silent) {
      this.parkingSites.set([...this.parkingSites()]);
      this.previewChange.emit();
    }
  }

  moveParkingSite(id: string, lat: number, lng: number, silent = false): void {
    const site = this.parkingSites().find((s) => s.id === id);
    if (!site) {
      return;
    }
    this.setParkingCoordinates(site, { lat, lng }, silent);
  }

  onParkingFieldChange(): void {
    this.parkingSites.set([...this.parkingSites()]);
    this.previewChange.emit();
  }

  confirmDeleteParking(event: Event, site: RockExplorerParkingSite): void {
    this.confirmDialog.open({
      message: this.transloco.translate(
        marker('rockExplorer.parkingDeleteConfirm'),
      ),
      acceptLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteYes'),
      ),
      rejectLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteNo'),
      ),
      destructive: true,
      accept: () => {
        this.parkingSites.set(
          this.parkingSites().filter((s) => s.id !== site.id),
        );
        if (this.pickingParkingId() === site.id) {
          this.cancelMapPick();
        }
        this.emitCountChange();
        this.previewChange.emit();
      },
    });
  }

  openParkingMenu(event: Event, site: RockExplorerParkingSite): void {
    event.preventDefault();
    event.stopPropagation();
    this.parkingMenuItems = this.buildParkingMenuItems(site);
  }

  parkingButtonSeverity(
    site: RockExplorerParkingSite,
  ): 'default' | 'secondary' | 'destructive' {
    if (this.pickingParkingId() === site.id) {
      return 'destructive';
    }
    return this.parkingHasCoordinates(site) ? 'default' : 'secondary';
  }

  toggleMapPick(site: RockExplorerParkingSite): void {
    if (this.saving()) {
      return;
    }
    if (this.pickingParkingId() === site.id) {
      this.cancelMapPick();
      return;
    }
    this.cancelPathDraw();
    this.pickingParkingId.set(site.id);
    this.mapPickChange.emit(true);
  }

  cancelMapPick(): void {
    if (!this.pickingParkingId()) {
      return;
    }
    this.pickingParkingId.set(null);
    this.mapPickChange.emit(false);
  }

  applyMapPick(lat: number, lng: number): void {
    const site = this.parkingSites().find(
      (s) => s.id === this.pickingParkingId(),
    );
    if (!site) {
      this.cancelMapPick();
      return;
    }
    this.setParkingCoordinates(site, { lat, lng });
    this.cancelMapPick();
  }

  openCoordinatesDialog(site: RockExplorerParkingSite): void {
    this.coordinatesDialogParkingId = site.id;
    this.coordinatesDialogValue = parkingSiteCoordinates(site);
    this.coordinatesDialogVisible = true;
  }

  closeCoordinatesDialog(): void {
    this.coordinatesDialogVisible = false;
    this.coordinatesDialogParkingId = null;
    this.coordinatesDialogValue = null;
  }

  applyCoordinatesDialog(): void {
    const site = this.parkingSites().find(
      (s) => s.id === this.coordinatesDialogParkingId,
    );
    if (site && this.coordinatesDialogValue) {
      this.setParkingCoordinates(site, this.coordinatesDialogValue);
    }
    this.closeCoordinatesDialog();
  }

  focusParking(site: RockExplorerParkingSite): void {
    const coords = parkingSiteCoordinates(site);
    if (!coords) {
      return;
    }
    this.focusCoordinates.emit(coords);
  }

  addPath(): void {
    this.cancelMapPick();
    this.cancelPathDraw();
    const path: RockExplorerPath = {
      id: newPathId(),
      title: null,
      description: null,
      geometry: { type: 'LineString', coordinates: [] },
    };
    this.paths.set([...this.paths(), path]);
    this.emitCountChange();
    this.startPathDraw(path);
  }

  pathHasGeometry(path: RockExplorerPath): boolean {
    return (path.geometry?.coordinates?.length ?? 0) >= 2;
  }

  startPathDraw(path: RockExplorerPath): void {
    if (this.saving()) {
      return;
    }
    this.cancelMapPick();
    this.drawingPathId.set(path.id);
    this.selectedPathVertexIndex.set(null);
    this.pathDraftVertices.set(
      (path.geometry?.coordinates ?? []).map((c) => [c[0], c[1]]),
    );
    this.pathDrawChange.emit(true);
    this.previewChange.emit();
  }

  cancelPathDraw(): void {
    if (!this.drawingPathId()) {
      return;
    }
    const draftId = this.drawingPathId();
    this.drawingPathId.set(null);
    this.pathDraftVertices.set([]);
    this.selectedPathVertexIndex.set(null);
    this.pathDrawChange.emit(false);
    const path = this.paths().find((p) => p.id === draftId);
    if (path && !this.pathHasGeometry(path)) {
      this.paths.set(this.paths().filter((p) => p.id !== draftId));
      this.emitCountChange();
    }
    this.previewChange.emit();
  }

  finishPathDraw(): void {
    if (!this.drawingPathId() || this.pathDraftVertices().length < 2) {
      return;
    }
    const path = this.paths().find((p) => p.id === this.drawingPathId());
    if (!path) {
      this.cancelPathDraw();
      return;
    }
    path.geometry = {
      type: 'LineString',
      coordinates: this.pathDraftVertices().map(
        (c) => [c[0], c[1]] as [number, number],
      ),
    };
    this.drawingPathId.set(null);
    this.pathDraftVertices.set([]);
    this.selectedPathVertexIndex.set(null);
    this.pathDrawChange.emit(false);
    this.previewChange.emit();
  }

  undoPathVertex(): void {
    if (this.pathDraftVertices().length === 0) {
      return;
    }
    this.pathDraftVertices.set(this.pathDraftVertices().slice(0, -1));
    if (
      this.selectedPathVertexIndex() != null &&
      this.selectedPathVertexIndex() >= this.pathDraftVertices().length
    ) {
      this.selectedPathVertexIndex.set(null);
    }
    this.pathDraftChange.emit();
  }

  applyPathVertex(lng: number, lat: number): void {
    if (!this.drawingPathId()) {
      return;
    }
    this.selectedPathVertexIndex.set(null);
    // Push in place so any shared draft FeatureCollection keeps working.
    this.pathDraftVertices.set([...this.pathDraftVertices(), [lng, lat]]);
    this.pathDraftChange.emit();
  }

  movePathVertex(
    index: number,
    lng: number,
    lat: number,
    silent = false,
  ): void {
    if (
      !this.drawingPathId() ||
      index < 0 ||
      index >= this.pathDraftVertices().length
    ) {
      return;
    }
    // Mutate in place for smooth dragging (avoid array realloc + CD each frame).
    this.pathDraftVertices()[index][0] = lng;
    this.pathDraftVertices()[index][1] = lat;
    if (!silent) {
      this.pathDraftChange.emit();
    }
  }

  selectPathVertex(index: number | null): void {
    if (
      index != null &&
      (index < 0 || index >= this.pathDraftVertices().length)
    ) {
      return;
    }
    if (this.selectedPathVertexIndex() === index) {
      return;
    }
    this.selectedPathVertexIndex.set(index);
    this.pathDraftChange.emit();
  }

  deletePathVertex(index?: number): void {
    const target = index ?? this.selectedPathVertexIndex();
    if (
      target == null ||
      target < 0 ||
      target >= this.pathDraftVertices().length
    ) {
      return;
    }
    this.pathDraftVertices.set(
      this.pathDraftVertices().filter((_, i) => i !== target),
    );
    this.selectedPathVertexIndex.set(null);
    this.pathDraftChange.emit();
  }

  clearPathGeometry(path: RockExplorerPath): void {
    path.geometry = { type: 'LineString', coordinates: [] };
    if (this.drawingPathId() === path.id) {
      this.pathDraftVertices.set([]);
    }
    this.previewChange.emit();
  }

  confirmDeletePath(event: Event, path: RockExplorerPath): void {
    this.confirmDialog.open({
      message: this.transloco.translate(
        marker('rockExplorer.pathDeleteConfirm'),
      ),
      acceptLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteYes'),
      ),
      rejectLabel: this.transloco.translate(
        marker('rockExplorer.imageDeleteNo'),
      ),
      destructive: true,
      accept: () => {
        if (this.drawingPathId() === path.id) {
          this.drawingPathId.set(null);
          this.pathDraftVertices.set([]);
          this.pathDrawChange.emit(false);
        }
        this.paths.set(this.paths().filter((p) => p.id !== path.id));
        this.emitCountChange();
        this.previewChange.emit();
      },
    });
  }

  focusPath(path: RockExplorerPath): void {
    const coords = path.geometry?.coordinates;
    if (!coords?.length) {
      return;
    }
    this.focusPathGeometry.emit(
      coords.map((c) => [c[0], c[1]] as [number, number]),
    );
  }

  getParkingMapFeatures(): Feature<Geometry>[] {
    return this.parkingSites()
      .filter((site) => this.parkingHasCoordinates(site))
      .map((site) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [site.lng as number, site.lat as number],
        },
        properties: {
          id: site.id,
          title: site.title,
          description: site.description,
          type: 'PARKING',
        },
      }));
  }

  getPathMapFeatures(): Feature<Geometry>[] {
    return this.paths()
      .filter(
        (path) =>
          this.pathHasGeometry(path) && path.id !== this.drawingPathId(),
      )
      .map((path) => ({
        type: 'Feature' as const,
        geometry: path.geometry,
        properties: {
          id: path.id,
          title: path.title,
          description: path.description,
        },
      }));
  }

  getPathDraftCollection(): FeatureCollection<Geometry> {
    const features: Feature<Geometry>[] = [];
    if (this.pathDraftVertices().length >= 2) {
      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: this.pathDraftVertices(),
        },
        properties: { draft: true },
      });
    }
    this.pathDraftVertices().forEach((coord, index) => {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coord },
        properties: {
          draft: true,
          vertexIndex: index,
          selected: this.selectedPathVertexIndex() === index,
        },
      });
    });
    return { type: 'FeatureCollection', features };
  }

  private syncFromObject(): void {
    this.parkingSites.set(cloneParkingSites(this.object.parkingSites));
    this.paths.set(clonePaths(this.object.paths));
    this.emitCountChange();
    this.previewChange.emit();
  }

  private emitCountChange(): void {
    this.countChange.emit(this.parkingSites().length + this.paths().length);
  }

  private snapshotEditState(): void {
    this.parkingSnapshot = cloneParkingSites(this.parkingSites());
    this.pathsSnapshot = clonePaths(this.paths());
  }

  private cancelMapInteractions(): void {
    this.cancelMapPick();
    this.cancelPathDraw();
  }

  private buildParkingMenuItems(site: RockExplorerParkingSite): MenuItem[] {
    return [
      {
        label: this.transloco.translate(
          marker('rockExplorer.parkingShowOnMap'),
        ),
        icon: 'pi pi-eye',
        disabled: !this.parkingHasCoordinates(site),
        command: () => this.focusParking(site),
      },
      {
        label: this.transloco.translate(
          marker('rockExplorer.parkingPickOnMap'),
        ),
        icon: 'pi pi-map-marker',
        command: () => this.toggleMapPick(site),
      },
      {
        label: this.transloco.translate(
          marker('rockExplorer.parkingEnterCoordinates'),
        ),
        icon: 'pi pi-pencil',
        command: () => this.openCoordinatesDialog(site),
      },
    ];
  }
}
