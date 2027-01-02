import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { SectorsService } from '../../../services/crud/sectors.service';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { catchError, switchMap, take } from 'rxjs/operators';
import { EMPTY, forkJoin, Observable, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Area } from '../../../models/area';
import { Sector } from '../../../models/sector';
import { Line } from '../../../models/line';
import { TopoImage } from '../../../models/topo-image';
import { AreasService } from '../../../services/crud/areas.service';
import { Title } from '@angular/platform-browser';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import { UploadService } from '../../../services/crud/upload.service';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import {
  disabledMarkerTypesArea,
  MapMarkerType,
} from '../../../enums/map-marker-type';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { MapMarkerFormArrayComponent } from '../../maps/map-marker-form-array/map-marker-form-array.component';
import { FormSkeletonComponent } from '../../shared/components/form-skeleton/form-skeleton.component';
import { SingleImageUploadComponent } from '../../shared/forms/controls/single-image-upload/single-image-upload.component';
import { condicasterCragIdValidator } from '../../../utility/validators/condicaster.validators';
import { CondicasterEnabledDirective } from '../../shared/directives/condicaster-enabled.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { MoveObjectDialogComponent } from '../../shared/components/move-object-dialog/move-object-dialog.component';
import { environment } from '../../../../environments/environment';
import { ScheduledClosureFormComponent } from '../../shared/components/scheduled-closure-form/scheduled-closure-form.component';
import { ClosureState } from '../../../models/closure-state';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { DuplicateNameWarningComponent } from '../../shared/components/duplicate-name-warning/duplicate-name-warning.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideBan,
  lucideCircleQuestionMark,
  lucideInfo,
  lucideSave,
  lucideTrash2,
  lucideTriangleAlert,
} from '@ng-icons/lucide';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  CondicasterCragLink,
  CondicasterCragLinkComponent,
} from '../../shared/components/condicaster-crag-link/condicaster-crag-link.component';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Form component for creating and editing areas.
 */
@Component({
  selector: 'lc-area-form',
  templateUrl: './area-form.component.html',
  styleUrls: ['./area-form.component.scss'],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideBan,
      lucideCircleQuestionMark,
      lucideInfo,
      lucideSave,
      lucideTrash2,
      lucideTriangleAlert,
    }),
  ],
  imports: [
    LoadErrorComponent,
    LoadingButtonComponent,
    TranslocoDirective,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    WysiwygEditorComponent,
    MapMarkerFormArrayComponent,
    TranslocoPipe,
    FormSkeletonComponent,
    SingleImageUploadComponent,
    OutdoorModeDirective,
    CondicasterEnabledDirective,
    MoveObjectDialogComponent,
    ScheduledClosureFormComponent,
    DuplicateNameWarningComponent,
    CondicasterCragLinkComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmInput,
    HlmCheckbox,
    HlmTooltip,
    NgIcon,
  ],
})
export class AreaFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChild('moveDialog') moveDialog: MoveObjectDialogComponent;

  public areaForm: FormGroup;
  public readonly loadingState = signal(LoadingState.INITIAL_LOADING);
  public loadingStates = LoadingState;
  public readonly area = signal<Area | null>(null);
  /** The data the form needs could not be loaded, so the form is not shown. */
  public readonly loadFailed = signal(false);
  public editMode = false;
  public readonly parentSector = signal<Sector | null>(null);

  /** Other points on this area. Null until the area exists. */
  referenceMarkerQuery(): { 'area-id': string } | null {
    const id = this.area()?.id;
    return id ? { 'area-id': id } : null;
  }
  public parentClosureState: ClosureState | null = null;

  private cragSlug: string;
  private sectorSlug: string;
  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private areasService = inject(AreasService);
  private sectorsService = inject(SectorsService);
  private uploadService = inject(UploadService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private closureStateService = inject(ClosureStateService);
  private pageTitleService = inject(PageTitleService);

  public findAreasByName = (
    name: string,
    excludeId: string | null = null,
  ): Observable<Area[]> => this.areasService.findByName(name, excludeId);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.loadForm();
  }

  /**
   * Loads the parent sector and, in edit mode, the area, then builds the form.
   * Also the retry after a failed load.
   */
  loadForm() {
    this.loadFailed.set(false);
    this.cragSlug = this.route.snapshot.paramMap.get('crag-slug');
    this.sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
    const areaSlug = this.route.snapshot.paramMap.get('area-slug');

    forkJoin([
      this.sectorsService.getSector(this.sectorSlug),
      this.closureStateService.getSectorClosureState(this.sectorSlug),
    ])
      .pipe(
        catchError((e) => {
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe(([sector, parentClosureState]) => {
        this.parentSector.set(sector);
        this.parentClosureState = parentClosureState;
        this.buildForm();
        if (areaSlug) {
          this.editMode = true;
          this.setPageTitle();
          this.areaForm.disable();
          this.areasService
            .getArea(areaSlug)
            .pipe(
              catchError((e) => {
                if (e.status === 404) {
                  this.router.navigate(['/not-found']);
                  return EMPTY;
                }
                this.loadFailed.set(true);
                // An ended session is handled by the auth flow, so it is not
                // passed on as an unhandled error.
                if (e.status === 401) {
                  return EMPTY;
                }
                return throwError(() => e);
              }),
            )
            .subscribe((area) => {
              this.area.set(area);
              this.setFormValue();
              this.loadingState.set(LoadingState.DEFAULT);
            });
        } else {
          this.setPageTitle();
          this.store
            .select(selectInstanceName)
            .pipe(take(1))
            .subscribe((instanceName) => {
              this.title.setTitle(
                `${this.translocoService.translate(marker('areaFormBrowserTitle'))} - ${instanceName}`,
              );
            });
          this.areaForm.get('secret').setValue(sector.secret);
          this.loadingState.set(LoadingState.DEFAULT);
        }
      });
  }

  /** t(area.areaForm.editAreaTitle, area.areaForm.createAreaTitle) */
  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode
          ? 'area.areaForm.editAreaTitle'
          : 'area.areaForm.createAreaTitle',
      ),
    );
  }

  /**
   * Builds the area form.
   */
  private buildForm() {
    this.areaForm = this.fb.group({
      name: ['', [Validators.required, Validators.maxLength(120)]],
      description: [null],
      shortDescription: [null],
      portraitImage: [null],
      secret: [false],
      mapMarkers: [[]],
      condicasterCragId: [null, [condicasterCragIdValidator]],
      condicasterCragName: [null],
      closureSchedules: [[]],
    });
  }

  /**
   * Sets the form value based on an input sector and enables the form afterwards.
   */
  private setFormValue() {
    const area = this.area();
    if (!area) {
      return;
    }
    this.areaForm.enable();
    this.areaForm.patchValue({
      name: area.name,
      description: area.description,
      shortDescription: area.shortDescription,
      portraitImage: area.portraitImage,
      secret: area.secret,
      mapMarkers: area.mapMarkers,
      condicasterCragId: area.condicasterCragId,
      condicasterCragName: area.condicasterCragName,
      closureSchedules: area.closureSchedules ?? [],
    });
  }

  /**
   * Cancels the form.
   */
  cancel() {
    const area = this.area();
    if (area) {
      this.router.navigate([
        '/topo',
        this.cragSlug,
        this.sectorSlug,
        area.slug,
      ]);
    } else {
      this.router.navigate(['/topo', this.cragSlug, this.sectorSlug, 'areas']);
    }
  }

  /**
   * Saves the area and navigates to the area list.
   */
  public saveArea() {
    if (this.areaForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const area = new Area();
      area.name = this.areaForm.get('name').value;
      area.description = this.areaForm.get('description').value;
      area.shortDescription = this.areaForm.get('shortDescription').value;
      area.portraitImage = this.areaForm.get('portraitImage').value;
      area.secret = this.areaForm.get('secret').value;
      area.mapMarkers = this.areaForm.get('mapMarkers').value;
      area.closureSchedules = this.areaForm.get('closureSchedules').value ?? [];
      const condicasterCragId = this.areaForm.get('condicasterCragId').value;
      area.condicasterCragId =
        condicasterCragId === null || condicasterCragId === ''
          ? null
          : Number(condicasterCragId);
      area.condicasterCragName = area.condicasterCragId
        ? this.areaForm.get('condicasterCragName').value || null
        : null;
      const existing = this.area();
      if (existing) {
        area.slug = existing.slug;
        this.uploadService
          .saveFileFocusIfChanged(area.portraitImage)
          .pipe(switchMap(() => this.areasService.updateArea(area)))
          .subscribe({
            next: (area) => {
              this.store.dispatch(toastNotification('AREA_UPDATED'));
              this.router.navigate([
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                area.slug,
              ]);
              this.loadingState.set(LoadingState.DEFAULT);
            },
            // Without this the form stays disabled on its spinner after a failed save.
            error: () => this.loadingState.set(LoadingState.DEFAULT),
          });
      } else {
        this.uploadService
          .saveFileFocusIfChanged(area.portraitImage)
          .pipe(
            switchMap(() =>
              this.areasService.createArea(area, this.sectorSlug),
            ),
          )
          .subscribe({
            next: () => {
              this.store.dispatch(toastNotification('AREA_CREATED'));
              this.router.navigate([
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                'areas',
              ]);
              this.loadingState.set(LoadingState.DEFAULT);
            },
            error: () => this.loadingState.set(LoadingState.DEFAULT),
          });
      }
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Asks if the area should really get deleted.
   * @param event Click event.
   */
  confirmDeleteArea(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('area.askReallyWantToDeleteArea'),
      ),
      acceptLabel: this.translocoService.translate(marker('area.yesDelete')),
      rejectLabel: this.translocoService.translate(marker('area.noDontDelete')),
      accept: () => {
        this.deleteArea();
      },
      destructive: true,
    });
  }

  /**
   * Deletes the area and navigates to the area list.
   */
  public deleteArea() {
    const area = this.area();
    if (!area) {
      return;
    }
    this.areasService.deleteArea(area).subscribe(() => {
      this.store.dispatch(toastNotification('AREA_DELETED'));
      this.router.navigate(['/topo', this.cragSlug, this.sectorSlug, 'areas']);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }

  protected markerCoordinates(): Coordinates | null {
    const markers = this.areaForm?.get('mapMarkers')?.value as
      { coordinates?: Coordinates }[] | null;
    return markers?.find((marker) => marker?.coordinates)?.coordinates ?? null;
  }

  protected setCondicasterCrag(link: CondicasterCragLink | null): void {
    this.areaForm.patchValue({
      condicasterCragId: link?.cragId ?? null,
      condicasterCragName: link?.name ?? null,
    });
  }

  protected readonly disabledMarkerTypesArea = disabledMarkerTypesArea;
  protected readonly MapMarkerType = MapMarkerType;

  openMoveDialog() {
    const area = this.area();
    const parentSector = this.parentSector();
    if (!area || !parentSector) {
      return;
    }
    this.moveDialog.open(area, parentSector.id);
  }

  onObjectMoved(obj: Sector | Area | Line | TopoImage) {
    this.router.navigate([(obj as Area).routerLink]);
  }

  protected readonly environment = environment;
}
