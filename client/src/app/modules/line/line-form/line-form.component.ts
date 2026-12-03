import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { select, Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import {
  catchError,
  filter,
  map,
  pairwise,
  startWith,
  take,
} from 'rxjs/operators';
import { EMPTY, forkJoin, Observable, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Line } from '../../../models/line';
import { Video } from '../../../models/video';
import { LinesService } from '../../../services/crud/lines.service';
import { yearOfDateNotInFutureValidator } from '../../../utility/validators/year-not-in-future.validator';
import { externalVideoUrlValidator } from '../../../utility/validators/external-video-url.validator';
import { startSecondsValidator } from '../../../utility/validators/start-seconds.validator';
import { providerForUrl } from '../../../utility/video-source';
import { UploadService } from '../../../services/crud/upload.service';
import { StartingPosition } from '../../../enums/starting-position';
import { Drying } from '../../../enums/drying';
import { Title } from '@angular/platform-browser';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import {
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { AreasService } from '../../../services/crud/areas.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineType } from '../../../enums/line-type';
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { Area } from '../../../models/area';
import { TopoImage } from '../../../models/topo-image';
import { defaultScaleName, Scale } from '../../../models/scale';
import { AsyncPipe } from '@angular/common';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { AdvancedColorPickerComponent } from '../../shared/forms/controls/advanced-color-picker/advanced-color-picker.component';
import { GymModeDirective } from '../../shared/directives/gym-mode.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { TranslateSpecialGradesPipe } from '../../shared/pipes/translate-special-grades.pipe';
import { AsFormArrayPipe } from '../../shared/pipes/as-form-array.pipe';
import { AsFormGroupPipe } from '../../shared/pipes/as-form-group.pipe';
import { FormSkeletonComponent } from '../../shared/components/form-skeleton/form-skeleton.component';
import { FaDefaultFormat } from '../../../enums/fa-default-format';
import { dateNotInFutureValidator } from '../../../utility/validators/date-not-in-future.validator';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MoveObjectDialogComponent } from '../../shared/components/move-object-dialog/move-object-dialog.component';
import { ScheduledClosureFormComponent } from '../../shared/components/scheduled-closure-form/scheduled-closure-form.component';
import { ClosureState } from '../../../models/closure-state';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { DuplicateNameWarningComponent } from '../../shared/components/duplicate-name-warning/duplicate-name-warning.component';
import { filterSelectableGrades } from '../../../utility/grade/filter-selectable-grades';
import { Grade } from '../../../models/scale';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmDatePickerImports } from '@spartan-ng/helm/date-picker';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmProgress, HlmProgressIndicator } from '@spartan-ng/helm/progress';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideBan,
  lucideCircleQuestionMark,
  lucideClock,
  lucideInfo,
  lucidePlus,
  lucideSave,
  lucideStar,
  lucideTrash2,
  lucideTriangleAlert,
  lucideUndo2,
  lucideX,
} from '@ng-icons/lucide';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

/** Both ends are required together, and the lower grade cannot be harder. */
function assumedGradeBoundsValidator(control: AbstractControl) {
  const grade = control.get('grade')?.value;
  const min = control.get('assumedGradeMin')?.value;
  const max = control.get('assumedGradeMax')?.value;
  if (grade == null || grade >= 0 || (min == null && max == null)) {
    return null;
  }
  if (min == null || max == null) {
    return { assumedGradeIncomplete: true };
  }
  if (min > max) {
    return { assumedGradeOrder: true };
  }
  return null;
}

/**
 * Form component for lines.
 */
@Component({
  selector: 'lc-line-form',
  templateUrl: './line-form.component.html',
  styleUrls: ['./line-form.component.scss'],
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideBan,
      lucideCircleQuestionMark,
      lucideClock,
      lucideInfo,
      lucidePlus,
      lucideSave,
      lucideStar,
      lucideTrash2,
      lucideTriangleAlert,
      lucideUndo2,
      lucideX,
    }),
  ],
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    WysiwygEditorComponent,
    AdvancedColorPickerComponent,
    GymModeDirective,
    OutdoorModeDirective,
    TranslateSpecialGradesPipe,
    TranslocoPipe,
    AsFormArrayPipe,
    AsFormGroupPipe,
    FormSkeletonComponent,
    AsyncPipe,
    FormsModule,
    MoveObjectDialogComponent,
    ScheduledClosureFormComponent,
    DuplicateNameWarningComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmInput,
    HlmCheckbox,
    ...HlmSelectImports,
    ...HlmDatePickerImports,
    HlmTooltip,
    HlmProgress,
    HlmProgressIndicator,
    NgIcon,
  ],
})
export class LineFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChild('moveDialog') moveDialog: MoveObjectDialogComponent;

  public lineForm: FormGroup;
  public readonly loadingState = signal(LoadingState.INITIAL_LOADING);
  public loadingStates = LoadingState;

  public crag: Crag;
  public sector: Sector;
  public area: Area;

  public readonly line = signal<Line | null>(null);
  public readonly viewerIsModerator = signal(false);
  public readonly editMode = signal(false);
  public readonly grades = signal<Grade[] | null>(null);
  public readonly assumedGradeOptions = signal<Grade[]>([]);
  public startingPositions = [
    StartingPosition.STAND,
    StartingPosition.SIT,
    StartingPosition.CROUCH,
    StartingPosition.LAYDOWN,
    StartingPosition.FRENCH,
    StartingPosition.CANDLE,
  ];
  public dryingOptions = [Drying.FAST, Drying.SLOW];
  public today = new Date(new Date().getFullYear(), 11, 31);
  public readonly parentArea = signal<Area | null>(null);
  public readonly parentClosureState = signal<ClosureState | null>(null);
  public readonly faFormat = signal(FaDefaultFormat.YEAR);
  public faFormats = FaDefaultFormat;
  public groupedScales: Record<LineType, Scale[]> = null;

  public defaultScales: Record<LineType, string | null> = {
    [LineType.BOULDER]: null,
    [LineType.SPORT]: null,
    [LineType.TRAD]: null,
  };

  public readonly typeOptions = signal<
    { label: string; value: string }[] | null
  >(null);
  public readonly scaleOptions = signal<
    { label: string; value: string }[] | null
  >(null);
  public readonly videoUploadsEnabled = toSignal(
    inject(Store)
      .select(selectInstanceSettingsState)
      .pipe(map((settings) => settings.videoUploadsEnabled === true)),
    { initialValue: false },
  );
  public readonly uploadingVideoIndex = signal<number | null>(null);
  public readonly videoUploadProgress = signal<number | null>(null);
  public readonly videoUploadIndeterminate = signal(false);

  private uploadService = inject(UploadService);
  private cragSlug: string;
  private sectorSlug: string;
  private areaSlug: string;
  /** Set when this form was opened to draw the new line on a topo image. */
  private drawOnTopoImageId: string | null = null;

  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private fb = inject(FormBuilder);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private linesService = inject(LinesService);
  private areasService = inject(AreasService);
  private translocoService = inject(TranslocoService);
  private translateSpecialGradesService = inject(TranslateSpecialGradesService);
  private languageService = inject(LanguageService);
  private pageTitleService = inject(PageTitleService);
  private scalesService = inject(ScalesService);
  private closureStateService = inject(ClosureStateService);

  public findLinesByName = (
    name: string,
    excludeId: string | null = null,
  ): Observable<Line[]> => this.linesService.findByName(name, excludeId);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    waitForAuthState(this.store)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((auth) => {
        this.viewerIsModerator.set(!!auth.user?.moderator);
      });
    this.cragSlug = this.route.snapshot.paramMap.get('crag-slug');
    this.sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
    this.areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.drawOnTopoImageId =
      this.route.snapshot.queryParamMap.get('drawOnTopoImage');
    const lineSlug = this.route.snapshot.paramMap.get('line-slug');

    forkJoin([
      this.areasService.getArea(this.areaSlug),
      this.closureStateService.getAreaClosureState(this.areaSlug),
      this.scalesService.getScales(),
    ]).subscribe(([area, parentClosureState, scales]) => {
      this.parentArea.set(area);
      this.parentClosureState.set(parentClosureState);

      this.groupedScales = {
        [LineType.BOULDER]: [],
        [LineType.SPORT]: [],
        [LineType.TRAD]: [],
      };
      scales
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach((scale) => this.groupedScales[scale.lineType].push(scale));

      this.defaultScales[LineType.BOULDER] = defaultScaleName(
        scales,
        LineType.BOULDER,
      );
      this.defaultScales[LineType.SPORT] = defaultScaleName(
        scales,
        LineType.SPORT,
      );
      this.defaultScales[LineType.TRAD] = defaultScaleName(
        scales,
        LineType.TRAD,
      );

      this.buildTypeOptions();

      this.buildForm();
      this.lineForm
        .get('type')
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((item) => {
          const scaleOptions = this.groupedScales[item].map((scale) => ({
            label: scale.name,
            value: scale.name,
          }));
          this.scaleOptions.set(scaleOptions);
          this.lineForm
            .get('scale')
            .setValue(this.defaultScales[item] ?? scaleOptions[0].value);
          if (item !== LineType.SPORT) {
            this.lineForm.get('bolter').setValue(null);
            this.lineForm.get('boltDate').setValue(null);
          }
        });
      this.lineForm
        .get('scale')
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((item) => {
          if (!this.editMode()) {
            this.lineForm.get('assumedGradeMin').setValue(null);
            this.lineForm.get('assumedGradeMax').setValue(null);
          }
          this.syncAssumedGradeOptions();
          if (this.editMode()) return;

          this.scalesService
            .getScale(this.lineForm.get('type').value, item)
            .subscribe((scale) => {
              const grades = this.filterGradesForSelect(scale.grades);
              this.grades.set(grades);
              const line = this.line();
              if (!line || line.type != item) {
                this.lineForm.get('grade').reset();
              } else {
                this.lineForm
                  .get('grade')
                  .setValue(
                    grades.filter((g) => g.value == line.authorGradeValue)[0],
                  );
              }
            });
        });

      if (lineSlug) {
        this.editMode.set(true);
        this.setPageTitle();
        this.lineForm.disable();
        forkJoin([
          this.linesService.getLine(lineSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return throwError(() => e);
            }),
          ),
          waitForAuthState(this.store),
        ]).subscribe(([line, auth]) => {
          this.viewerIsModerator.set(!!auth.user?.moderator);
          const ownsDraft =
            line.publicationStatus === 'draft' &&
            line.createdById === auth.user?.id;
          if (line.publicationStatus === 'draft' && !ownsDraft) {
            if (this.viewerIsModerator()) {
              this.router.navigate(['/suggestions'], {
                queryParams: { line: line.slug },
              });
              return;
            }
            this.router.navigate(['']);
            return;
          }
          if (!this.viewerIsModerator() && line.publicationStatus !== 'draft') {
            this.router.navigate(['']);
            return;
          }
          this.line.set(line);
          this.buildTypeOptionsForLine();
          // find() must always find a result if the backend state is not corrupted
          const scale = this.groupedScales[line.type].find(
            (scale) => scale.name == line.gradeScale,
          );
          this.scaleOptions.set([{ label: scale.name, value: scale.name }]);
          this.grades.set(this.filterGradesForSelect(scale.grades));

          this.setFormValue();
          this.loadingState.set(LoadingState.DEFAULT);
        });
        // Rebuild type/scale labels on language change
        this.languageService.renderedLanguage$
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((rendered) => {
            if (!rendered) return;
            this.setPageTitle();
            if (this.editMode()) {
              if (this.line()) {
                this.buildTypeOptionsForLine();
              }
            } else {
              this.buildTypeOptions();
            }
          });
      } else {
        this.setPageTitle();
        this.store.select(selectInstanceName).subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('lineFormBrowserTitle'))} - ${instanceName}`,
          );
        });
        this.lineForm.get('secret').setValue(this.parentArea()?.secret);
        this.lineForm.get('type').setValue(LineType.BOULDER);
        this.loadingState.set(LoadingState.DEFAULT);
      }
    });
  }

  /** t(line.lineForm.editLineTitle, line.lineForm.createLineTitle) */
  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode()
          ? 'line.lineForm.editLineTitle'
          : 'line.lineForm.createLineTitle',
      ),
    );
  }

  /**
   * Builds the line form.
   */
  private buildForm() {
    this.store
      .select(selectInstanceSettingsState)
      .subscribe((instanceSettings) => {
        this.faFormat.set(instanceSettings.faDefaultFormat);
        this.lineForm = this.fb.group(
          {
            name: ['', [Validators.required, Validators.maxLength(120)]],
            description: [null],
            color: [
              instanceSettings.gymMode ? instanceSettings.arrowColor : null,
            ],
            videos: this.fb.array([]),
            type: [LineType.BOULDER, [Validators.required]],
            scale: [
              this.groupedScales[LineType.BOULDER][0],
              [Validators.required],
            ],
            grade: [null, [Validators.required]],
            assumedGradeMin: [null],
            assumedGradeMax: [null],
            rating: [null],
            faYear: [null, [yearOfDateNotInFutureValidator()]],
            faDate: [null, [dateNotInFutureValidator()]],
            faName: [null, [Validators.maxLength(120)]],
            routesetter: [null, [Validators.maxLength(120)]],
            setDate: [null, [dateNotInFutureValidator()]],
            bolter: [null, [Validators.maxLength(120)]],
            boltDate: [null, [dateNotInFutureValidator()]],
            startingPosition: [
              instanceSettings.defaultStartingPosition ??
                StartingPosition.STAND,
              [Validators.required],
            ],
            drying: [null],
            variant: [false],
            eliminate: [false],
            traverse: [false],
            highball: [false],
            lowball: [false],
            morpho: [false],
            noTopout: [false],
            badDropzone: [false],
            childFriendly: [false],
            roof: [false],
            slab: [false],
            vertical: [false],
            overhang: [false],
            athletic: [false],
            technical: [false],
            endurance: [false],
            cruxy: [false],
            dyno: [false],
            jugs: [false],
            sloper: [false],
            crimps: [false],
            pockets: [false],
            pinches: [false],
            undercling: [false],
            crack: [false],
            dihedral: [false],
            compression: [false],
            arete: [false],
            mantle: [false],
            secret: [false],
            closureSchedules: [[]],
          },
          { validators: assumedGradeBoundsValidator },
        );

        this.lineForm
          .get('grade')
          .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(() => {
            this.setFormDisabledState();
          });
        this.cdr.markForCheck();
      });
  }

  get faInputsDisabled(): boolean {
    const gradeValue = this.lineForm?.get('grade')?.value;
    return gradeValue != null && gradeValue < 0;
  }

  setFormDisabledState() {
    if (this.faInputsDisabled) {
      this.lineForm.get('faYear').disable();
      this.lineForm.get('faDate').disable();
      this.lineForm.get('faName').disable();
      this.lineForm.get('faYear').setValue(null);
      this.lineForm.get('faDate').setValue(null);
      this.lineForm.get('faName').setValue(null);
    } else {
      this.lineForm.get('faYear').enable();
      this.lineForm.get('faDate').enable();
      this.lineForm.get('faName').enable();
      this.lineForm.get('assumedGradeMin')?.setValue(null);
      this.lineForm.get('assumedGradeMax')?.setValue(null);
    }
  }

  resetAssumedGradeBounds(): void {
    this.lineForm.get('assumedGradeMin')?.setValue(null);
    this.lineForm.get('assumedGradeMax')?.setValue(null);
  }

  get showAssumedGradeBounds(): boolean {
    const gradeValue = this.lineForm?.get('grade')?.value;
    return (
      gradeValue != null &&
      gradeValue < 0 &&
      this.assumedGradeOptions().length > 0
    );
  }

  get assumedGradeMinOptions(): Grade[] {
    const max = this.lineForm?.get('assumedGradeMax')?.value;
    return this.assumedGradeOptions().filter(
      (grade) => max == null || grade.value <= max,
    );
  }

  get assumedGradeMaxOptions(): Grade[] {
    const min = this.lineForm?.get('assumedGradeMin')?.value;
    return this.assumedGradeOptions().filter(
      (grade) => min == null || grade.value >= min,
    );
  }

  /**
   * Real grades of the selected scale. Drops a stored bound that is no longer
   * a grade on that scale.
   */
  private syncAssumedGradeOptions() {
    const type = this.lineForm?.get('type')?.value;
    const name = this.lineForm?.get('scale')?.value;
    const scale = this.groupedScales?.[type]?.find(
      (item) => item.name === name,
    );
    const assumedGradeOptions = (scale?.grades ?? [])
      .filter((grade) => grade.value > 0)
      .sort((a, b) => a.value - b.value);
    this.assumedGradeOptions.set(assumedGradeOptions);
    for (const key of ['assumedGradeMin', 'assumedGradeMax'] as const) {
      const current = this.lineForm?.get(key)?.value;
      if (
        current != null &&
        !assumedGradeOptions.some((grade) => grade.value === current)
      ) {
        this.lineForm.get(key).setValue(null);
      }
    }
  }

  /**
   * Adds a new line video control to the videos form array.
   */
  public addLineVideoFormControl(video?: {
    url?: string;
    title?: string;
    source?: string | null;
    fileId?: string | null;
    startSeconds?: number | null;
  }) {
    const source =
      video?.fileId || video?.source === 'upload' ? 'upload' : 'link';
    const instagram =
      source !== 'upload' && providerForUrl(video?.url) === 'instagram';
    const legacyUrl =
      source === 'link' && video?.url && !providerForUrl(video.url)
        ? video.url
        : null;
    const group = this.fb.group({
      source: [source],
      url: [video?.url ?? null],
      title: [
        video?.title ?? this.translocoService.translate(marker('videoTitle')),
        [Validators.required, Validators.maxLength(120)],
      ],
      fileId: [video?.fileId ?? null],
      startSeconds: [
        instagram ? null : (video?.startSeconds ?? null),
        [startSecondsValidator()],
      ],
      showStart: [!instagram && (video?.startSeconds ?? 0) > 0],
      legacyUrl: [legacyUrl],
      fileLabel: [source === 'upload' ? video?.title || video?.url || '' : ''],
    });
    this.applyVideoValidators(group);
    const sourceControl = group.get('source');
    sourceControl.valueChanges
      .pipe(
        startWith(sourceControl.value),
        pairwise(),
        filter(([previous, next]) => previous !== next),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([, source]) => {
        if (source === 'link') {
          group.patchValue(
            {
              fileId: null,
              fileLabel: '',
              url: group.get('legacyUrl').value,
            },
            { emitEvent: false },
          );
        } else {
          group.patchValue(
            { url: null, fileId: null, fileLabel: '' },
            { emitEvent: false },
          );
          group.get('fileId').markAsUntouched();
        }
        this.applyVideoValidators(group);
      });
    group
      .get('url')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((url) => {
        if (providerForUrl(url) === 'instagram') {
          group.patchValue(
            { showStart: false, startSeconds: null },
            { emitEvent: false },
          );
        }
      });
    (this.lineForm.get('videos') as FormArray).push(group);
  }

  public uploadLineVideo(index: number, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (
      !file ||
      !this.videoUploadsEnabled() ||
      this.uploadingVideoIndex() !== null
    ) {
      return;
    }
    const group = (this.lineForm.get('videos') as FormArray).at(
      index,
    ) as FormGroup;
    this.uploadingVideoIndex.set(index);
    this.videoUploadProgress.set(0);
    this.videoUploadIndeterminate.set(false);
    group.patchValue({ fileLabel: file.name });
    this.uploadService
      .uploadFileWithProgress(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (update) => {
          if (update.file) {
            group.patchValue({
              source: 'upload',
              fileId: update.file.id,
              url: update.file.path,
              fileLabel: update.file.originalFilename || file.name,
            });
            this.applyVideoValidators(group);
            this.clearVideoUploadProgress();
            return;
          }
          if (!update.total || update.loaded >= update.total) {
            this.videoUploadIndeterminate.set(true);
            this.videoUploadProgress.set(null);
            return;
          }
          this.videoUploadIndeterminate.set(false);
          this.videoUploadProgress.set(
            Math.round((100 * update.loaded) / update.total),
          );
        },
        error: () => {
          this.clearVideoUploadProgress();
          this.store.dispatch(toastNotification('UNKNOWN_ERROR'));
        },
      });
  }

  private clearVideoUploadProgress() {
    this.uploadingVideoIndex.set(null);
    this.videoUploadProgress.set(null);
    this.videoUploadIndeterminate.set(false);
  }

  /**
   * Sets the form value based on an input crag and enables the form afterward.
   */
  private setFormValue() {
    const line = this.line();
    if (!line) {
      return;
    }
    if (line.faDate) {
      this.faFormat.set(FaDefaultFormat.DATE);
    } else if (line.faYear) {
      this.faFormat.set(FaDefaultFormat.YEAR);
    }

    for (const video of line.videos ?? []) {
      this.addLineVideoFormControl(video);
    }
    this.lineForm.patchValue({
      name: line.name,
      description: line.description,
      videos: (line.videos ?? []).map((video) => ({
        url: video.url,
        title: video.title,
        source: video.fileId || video.source === 'upload' ? 'upload' : 'link',
        fileId: video.fileId ?? null,
        startSeconds:
          video.fileId ||
          video.source === 'upload' ||
          providerForUrl(video.url) !== 'instagram'
            ? (video.startSeconds ?? null)
            : null,
      })),
      type: line.type,
      scale: line.gradeScale,
      grade: line.authorGradeValue,
      assumedGradeMin: line.assumedGradeMin,
      assumedGradeMax: line.assumedGradeMax,
      color: line.color,
      rating: line.authorRating,
      faYear: line.faYear ? new Date(line.faYear, 6, 15) : null,
      faDate: line.faDate,
      faName: line.faName,
      routesetter: line.routesetter,
      setDate: line.setDate,
      bolter: line.bolter,
      boltDate: line.boltDate,
      startingPosition: line.startingPosition,
      drying: line.drying,
      variant: line.variant,
      eliminate: line.eliminate,
      traverse: line.traverse,
      highball: line.highball,
      lowball: line.lowball,
      morpho: line.morpho,
      noTopout: line.noTopout,
      badDropzone: line.badDropzone,
      childFriendly: line.childFriendly,
      roof: line.roof,
      slab: line.slab,
      vertical: line.vertical,
      overhang: line.overhang,
      athletic: line.athletic,
      technical: line.technical,
      endurance: line.endurance,
      cruxy: line.cruxy,
      dyno: line.dyno,
      jugs: line.jugs,
      sloper: line.sloper,
      crimps: line.crimps,
      pockets: line.pockets,
      pinches: line.pinches,
      undercling: line.undercling,
      crack: line.crack,
      dihedral: line.dihedral,
      compression: line.compression,
      arete: line.arete,
      mantle: line.mantle,
      secret: line.secret,
      closureSchedules: line.closureSchedules ?? [],
    });
    this.lineForm.enable();
    this.syncAssumedGradeOptions();
    this.setFormDisabledState();
  }

  /**
   * Cancels the form.
   */
  cancel() {
    const line = this.line();
    if (line) {
      this.router.navigate([
        '/topo',
        this.cragSlug,
        this.sectorSlug,
        this.areaSlug,
        line.slug,
      ]);
    } else if (this.drawOnTopoImageId) {
      this.router.navigate(
        ['/topo', this.cragSlug, this.sectorSlug, this.areaSlug, 'topo-images'],
        { fragment: this.drawOnTopoImageId },
      );
    } else {
      this.router.navigate([
        '/topo',
        this.cragSlug,
        this.sectorSlug,
        this.areaSlug,
        'lines',
      ]);
    }
  }

  /**
   * Saves the line and navigates to the lines list.
   */
  public saveLine() {
    if (this.lineForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const line = new Line();
      line.name = this.lineForm.get('name').value;
      line.description = this.lineForm.get('description').value;
      line.color = this.lineForm.get('color').value;
      line.videos = this.lineForm.get('videos').value.map((video) =>
        Video.deserialize({
          url: video.source === 'upload' ? video.url : (video.url || '').trim(),
          title: (video.title || '').trim(),
          source: video.source,
          fileId: video.source === 'upload' ? video.fileId : null,
          startSeconds:
            (video.source !== 'upload' &&
              providerForUrl(video.url) === 'instagram') ||
            !video.showStart ||
            video.startSeconds === null ||
            video.startSeconds === ''
              ? null
              : Number(video.startSeconds),
        }),
      );
      line.type = this.lineForm.get('type').value;
      line.authorGradeValue = this.lineForm.get('grade').value;
      line.assumedGradeMin =
        line.authorGradeValue < 0
          ? this.lineForm.get('assumedGradeMin').value
          : null;
      line.assumedGradeMax =
        line.authorGradeValue < 0
          ? this.lineForm.get('assumedGradeMax').value
          : null;
      line.gradeScale = this.lineForm.get('scale').value;
      line.authorRating = this.lineForm.get('rating').value;
      line.faYear =
        this.faFormat() === FaDefaultFormat.YEAR &&
        this.lineForm.get('faYear').value
          ? this.lineForm.get('faYear').value.getFullYear()
          : null;
      line.faDate =
        this.faFormat() === FaDefaultFormat.DATE
          ? this.lineForm.get('faDate').value
          : null;
      line.faName = this.lineForm.get('faName').value;
      line.routesetter = this.lineForm.get('routesetter').value;
      line.setDate = this.lineForm.get('setDate').value;
      if (line.type === LineType.SPORT) {
        line.bolter = this.lineForm.get('bolter').value;
        line.boltDate = this.lineForm.get('boltDate').value;
      } else {
        line.bolter = null;
        line.boltDate = null;
      }
      line.startingPosition = this.lineForm.get('startingPosition').value;
      line.drying = this.lineForm.get('drying').value;
      line.variant = this.lineForm.get('variant').value;
      line.eliminate = this.lineForm.get('eliminate').value;
      line.traverse = this.lineForm.get('traverse').value;
      line.highball = this.lineForm.get('highball').value;
      line.lowball = this.lineForm.get('lowball').value;
      line.morpho = this.lineForm.get('morpho').value;
      line.noTopout = this.lineForm.get('noTopout').value;
      line.badDropzone = this.lineForm.get('badDropzone').value;
      line.childFriendly = this.lineForm.get('childFriendly').value;
      line.roof = this.lineForm.get('roof').value;
      line.slab = this.lineForm.get('slab').value;
      line.vertical = this.lineForm.get('vertical').value;
      line.overhang = this.lineForm.get('overhang').value;
      line.athletic = this.lineForm.get('athletic').value;
      line.technical = this.lineForm.get('technical').value;
      line.endurance = this.lineForm.get('endurance').value;
      line.cruxy = this.lineForm.get('cruxy').value;
      line.dyno = this.lineForm.get('dyno').value;
      line.jugs = this.lineForm.get('jugs').value;
      line.sloper = this.lineForm.get('sloper').value;
      line.crimps = this.lineForm.get('crimps').value;
      line.pockets = this.lineForm.get('pockets').value;
      line.pinches = this.lineForm.get('pinches').value;
      line.undercling = this.lineForm.get('undercling').value;
      line.crack = this.lineForm.get('crack').value;
      line.dihedral = this.lineForm.get('dihedral').value;
      line.compression = this.lineForm.get('compression').value;
      line.arete = this.lineForm.get('arete').value;
      line.mantle = this.lineForm.get('mantle').value;
      line.secret = this.lineForm.get('secret').value;
      if (this.viewerIsModerator()) {
        line.closureSchedules =
          this.lineForm.get('closureSchedules').value ?? [];
      }
      const existing = this.line();
      if (existing) {
        line.slug = existing.slug;
        this.linesService.updateLine(line).subscribe((line) => {
          this.store.dispatch(toastNotification('LINE_UPDATED'));
          this.router.navigate([
            '/topo',
            this.cragSlug,
            this.sectorSlug,
            this.areaSlug,
            line.slug,
          ]);
          this.loadingState.set(LoadingState.DEFAULT);
        });
      } else {
        this.linesService
          .createLine(line, this.areaSlug)
          .subscribe((createdLine) => {
            this.store.dispatch(toastNotification('LINE_CREATED'));
            if (this.drawOnTopoImageId) {
              void this.router.navigate(
                [
                  '/topo',
                  this.cragSlug,
                  this.sectorSlug,
                  this.areaSlug,
                  'topo-images',
                  this.drawOnTopoImageId,
                  'edit-line-paths',
                ],
                { queryParams: { line: createdLine.id } },
              );
            } else {
              this.router.navigate([
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                this.areaSlug,
                'lines',
              ]);
            }
            this.loadingState.set(LoadingState.DEFAULT);
          });
      }
    } else {
      this.formDirective.markAsTouched();
      for (const video of (this.lineForm.get('videos') as FormArray).controls) {
        video.get('fileId').markAsTouched();
      }
    }
  }

  /**
   * Asks if the line should really get deleted.
   * @param event Click event.
   */
  confirmDeleteLine(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('line.askReallyWantToDeleteLine'),
      ),
      acceptLabel: this.translocoService.translate(marker('line.yesDelete')),
      rejectLabel: this.translocoService.translate(marker('line.noDontDelete')),
      accept: () => {
        this.deleteLine();
      },
      destructive: true,
    });
  }

  /**
   * Deletes the line and navigates to the line list.
   */
  public deleteLine() {
    const line = this.line();
    if (!line) {
      return;
    }
    this.linesService.deleteLine(line).subscribe(() => {
      this.store.dispatch(toastNotification('LINE_DELETED'));
      this.router.navigate([
        '/topo',
        this.cragSlug,
        this.sectorSlug,
        this.areaSlug,
        'lines',
      ]);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }

  /**
   * Deletes the line video form control at the given index from the videos form array.
   * @param index Index of the control in the array.
   */
  public deleteLineVideoControl(index: number) {
    (this.lineForm.get('videos') as FormArray).removeAt(index);
  }

  public allowsVideoStart(group: FormGroup): boolean {
    return (
      group.get('source').value === 'upload' ||
      providerForUrl(group.get('url').value) !== 'instagram'
    );
  }

  public showVideoStart(index: number) {
    this.videoGroup(index).get('showStart').setValue(true);
  }

  public hideVideoStart(index: number) {
    this.videoGroup(index).patchValue({ showStart: false, startSeconds: null });
  }

  private videoGroup(index: number): FormGroup {
    return (this.lineForm.get('videos') as FormArray).at(index) as FormGroup;
  }

  private applyVideoValidators(group: FormGroup) {
    const upload = group.get('source').value === 'upload';
    const url = group.get('url');
    const fileId = group.get('fileId');
    if (upload) {
      url.setValidators([]);
      fileId.setValidators([Validators.required]);
    } else {
      url.setValidators([
        Validators.required,
        externalVideoUrlValidator(group.get('legacyUrl').value),
      ]);
      fileId.setValidators([]);
    }
    url.updateValueAndValidity({ emitEvent: false });
    fileId.updateValueAndValidity({ emitEvent: false });
  }

  public getDisplayUserGrades() {
    return this.store.pipe(
      select(selectInstanceSettingsState),
      take(1),
      map((instanceSettings) => instanceSettings.displayUserGrades),
    );
  }

  public getDisplayUserRatings() {
    return this.store.pipe(
      select(selectInstanceSettingsState),
      take(1),
      map((instanceSettings) => instanceSettings.displayUserRatings),
    );
  }

  private filterGradesForSelect(grades: Grade[]) {
    let noClosedProjects = false;
    this.store
      .select(selectInstanceSettingsState)
      .pipe(take(1))
      .subscribe((instanceSettings) => {
        noClosedProjects = instanceSettings.noClosedProjects;
      });
    return filterSelectableGrades(grades, {
      noClosedProjects,
      hideProjects: this.line()?.ascentCount > 0,
      keepGradeValue: this.line()?.authorGradeValue,
    });
  }

  public toggleFaFormat() {
    if (this.faInputsDisabled) {
      return;
    }
    if (this.faFormat() === FaDefaultFormat.YEAR) {
      this.faFormat.set(FaDefaultFormat.DATE);
      this.lineForm.get('faYear').setValue(null);
    } else {
      this.faFormat.set(FaDefaultFormat.YEAR);
      this.lineForm.get('faYear').setValue(null);
    }
  }

  private buildTypeOptions() {
    this.typeOptions.set(
      Object.entries(this.groupedScales)
        .filter(([_, v]) => v.length > 0)
        .map(([k]) => ({
          label: this.translocoService.translate(k),
          value: k,
        })),
    );
  }

  private buildTypeOptionsForLine() {
    const line = this.line();
    if (!line?.type) {
      return;
    }
    this.typeOptions.set([
      {
        label: this.translocoService.translate(line.type),
        value: line.type,
      },
    ]);
  }

  protected readonly LineType = LineType;

  formatDay = (date: Date) =>
    `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;

  formatYear = (date: Date) => String(date.getFullYear());

  setRating(star: number) {
    const control = this.lineForm.get('rating');
    control?.setValue(control.value === star ? null : star);
  }

  selectLabel = (value: unknown): string => this.labelForValue(value);

  private labelForValue(value: unknown): string {
    if (value == null || value === '') {
      return '';
    }
    const lists = [
      this.typeOptions(),
      this.scaleOptions(),
      this.grades(),
      this.assumedGradeMinOptions,
      this.assumedGradeMaxOptions,
    ];
    for (const list of lists) {
      const match = list?.find((option) => option?.value === value);
      if (!match) {
        continue;
      }
      if ('name' in match && match.name) {
        return this.translateSpecialGradesService.translate(match.name);
      }
      if ('label' in match && match.label) {
        return match.label;
      }
    }
    if (value === 'link' || value === 'upload') {
      // Keep this dynamic. A string literal is extracted into the root
      // catalogs as an empty key; the copy lives in the line scope.
      const sourceKey =
        value === 'link' ? 'videoSourceLink' : 'videoSourceUpload';
      return this.translocoService.translate(`line.lineForm.${sourceKey}`);
    }
    if (typeof value === 'string') {
      const translated = this.translocoService.translate(value);
      return translated === value ? value : translated;
    }
    return String(value);
  }

  openMoveDialog() {
    const line = this.line();
    const parentArea = this.parentArea();
    if (!line || !parentArea) {
      return;
    }
    this.moveDialog.open(line, parentArea.id);
  }

  onObjectMoved(obj: Sector | Area | Line | TopoImage) {
    this.router.navigate([(obj as Line).routerLink]);
  }
}
