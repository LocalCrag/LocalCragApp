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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { catchError, map, take } from 'rxjs/operators';
import { EMPTY, forkJoin, Observable, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { CLOSED_PROJECT_GRADE_VALUE, Line } from '../../../models/line';
import { User } from '../../../models/user';
import { Video } from '../../../models/video';
import { LinesService } from '../../../services/crud/lines.service';
import { yearOfDateNotInFutureValidator } from '../../../utility/validators/year-not-in-future.validator';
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
import { LineVideoFormComponent } from '../line-video-form/line-video-form.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { FormSkeletonComponent } from '../../shared/components/form-skeleton/form-skeleton.component';
import { FaDefaultFormat } from '../../../enums/fa-default-format';
import { dateNotInFutureValidator } from '../../../utility/validators/date-not-in-future.validator';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { ProjectOwnerInputComponent } from './project-owner-input/project-owner-input.component';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeftRight,
  lucideBan,
  lucideCircleQuestionMark,
  lucideInfo,
  lucidePlus,
  lucideSave,
  lucideStar,
  lucideTrash2,
  lucideTriangleAlert,
  lucideUndo2,
} from '@ng-icons/lucide';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

/** Both ends are required together, and the lower grade cannot be harder. */
/** A climbed project needs a real grade, not another project value. */
function proposedGradeValidator(control: AbstractControl) {
  const value = control.value;
  if (value == null || value < 0) {
    return { realGrade: true };
  }
  return null;
}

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
  styleUrl: './line-form.component.scss',
  providers: [
    provideIcons({
      lucideArrowLeftRight,
      lucideBan,
      lucideCircleQuestionMark,
      lucideInfo,
      lucidePlus,
      lucideSave,
      lucideStar,
      lucideTrash2,
      lucideTriangleAlert,
      lucideUndo2,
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
    LineVideoFormComponent,
    FormSkeletonComponent,
    LoadErrorComponent,
    AsyncPipe,
    FormsModule,
    MoveObjectDialogComponent,
    ScheduledClosureFormComponent,
    DuplicateNameWarningComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    RouterLink,
    HlmInput,
    HlmCheckbox,
    ...HlmSelectImports,
    ...HlmDatePickerImports,
    ProjectOwnerInputComponent,
    HlmTooltip,
    NgIcon,
  ],
})
export class LineFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;
  @ViewChild('moveDialog') moveDialog: MoveObjectDialogComponent;

  public lineForm: FormGroup;
  public readonly loadingState = signal(LoadingState.INITIAL_LOADING);
  /** The form data or the line to edit could not be loaded. */
  public readonly loadFailed = signal(false);
  public loadingStates = LoadingState;

  public crag: Crag;
  public sector: Sector;
  public area: Area;

  public readonly line = signal<Line | null>(null);
  public readonly viewerIsModerator = signal(false);
  public readonly editMode = signal(false);
  public readonly suggestProjectClimbed = signal(false);
  public readonly pendingSuggestionLink = signal<string[] | null>(null);
  public readonly faSuggestionTaken = signal(false);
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
  /** Line color is unused while topo lines are colored by grade. */
  public readonly colorLinesByScale = signal(false);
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
    this.suggestProjectClimbed.set(
      this.route.snapshot.data['suggestProjectClimbed'] === true,
    );
    this.store
      .select(selectInstanceSettingsState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((settings) => {
        this.colorLinesByScale.set(settings.colorLinesByScale);
      });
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
    this.loadFormData();
  }

  /**
   * Loads what the form is built from, and in edit mode the line. Also the
   * retry of the load-error state.
   */
  loadFormData() {
    const lineSlug = this.route.snapshot.paramMap.get('line-slug');
    this.loadFailed.set(false);

    const formData$ = forkJoin([
      this.areasService.getArea(this.areaSlug),
      this.closureStateService.getAreaClosureState(this.areaSlug),
      this.scalesService.getScales(),
    ]).pipe(catchError((e) => this.failLoad(e)));
    formData$.subscribe(([area, parentClosureState, scales]) => {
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
          if (this.suggestProjectClimbed()) {
            this.scalesService
              .getScale(this.lineForm.get('type').value, item)
              .subscribe((scale) => {
                const grades = this.filterGradesForSelect(scale.grades);
                this.grades.set(grades);
                const current = this.lineForm.get('grade').value;
                if (
                  current != null &&
                  !grades.some((grade) => grade.value === current)
                ) {
                  this.lineForm.get('grade').setValue(null);
                }
              });
            return;
          }
          if (this.editMode()) {
            // Lines without ascents may switch to another scale. The scales
            // from getScales() already carry their grades.
            const scale = this.groupedScales[
              this.lineForm.get('type').value
            ]?.find((scale) => scale.name === item);
            if (!scale) return;
            this.grades.set(this.filterGradesForSelect(scale.grades));
            if (item !== this.line()?.gradeScale) {
              this.lineForm.get('grade').reset();
              this.lineForm.get('assumedGradeMin').setValue(null);
              this.lineForm.get('assumedGradeMax').setValue(null);
            }
            return;
          }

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
        if (!this.suggestProjectClimbed()) {
          this.editMode.set(true);
        }
        this.setPageTitle();
        this.lineForm.disable();
        forkJoin([
          this.linesService.getLine(lineSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return this.failLoad(e);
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
          if (this.suggestProjectClimbed()) {
            // Moderators change the project directly instead of filing a suggestion.
            if (this.viewerIsModerator()) {
              this.router.navigate([
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                this.areaSlug,
                line.slug,
                'edit',
              ]);
              return;
            }
            // The form is only for a published project. Anything else goes back to the line.
            if (
              line.publicationStatus !== 'published' ||
              line.authorGradeValue >= 0
            ) {
              this.router.navigate([
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                this.areaSlug,
                line.slug,
              ]);
              return;
            }
            if (line.pendingProjectClimbedSuggestionExists) {
              if (line.pendingProjectClimbedSuggestionOwn) {
                // The suggestor gets a link to edit their open suggestion.
                this.pendingSuggestionLink.set([
                  '/topo',
                  this.cragSlug,
                  this.sectorSlug,
                  this.areaSlug,
                  line.pendingProjectClimbedSuggestionSlug,
                  'edit',
                ]);
              } else {
                // Anyone else only sees that a suggestion is already waiting.
                this.faSuggestionTaken.set(true);
              }
              this.loadingState.set(LoadingState.DEFAULT);
              return;
            }
          }
          // A non-moderator cannot edit a published line from this form.
          if (
            !this.viewerIsModerator() &&
            line.publicationStatus !== 'draft' &&
            !this.suggestProjectClimbed()
          ) {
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
        this.store
          .select(selectInstanceName)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((instanceName) => {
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

  /**
   * Shows the load-error state. An ended session (401) is left to the auth
   * flow; any other error is passed on, so it is still reported.
   */
  private failLoad(e: { status?: number }): Observable<never> {
    this.loadFailed.set(true);
    return e.status === 401 ? EMPTY : throwError(() => e);
  }

  /** t(line.lineForm.editLineTitle, line.lineForm.createLineTitle, line.lineForm.suggestProjectClimbedTitle) */
  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.suggestProjectClimbed()
          ? 'line.lineForm.suggestProjectClimbedTitle'
          : this.editMode()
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
      .pipe(takeUntilDestroyed(this.destroyRef))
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
            grade: [
              null,
              [
                this.suggestProjectClimbed()
                  ? proposedGradeValidator
                  : Validators.required,
              ],
            ],
            assumedGradeMin: [null],
            assumedGradeMax: [null],
            rating: [null],
            faYear: [null, [yearOfDateNotInFutureValidator()]],
            faDate: [null, [dateNotInFutureValidator()]],
            faName: [null, [Validators.maxLength(120)]],
            projectOwner: [null, [Validators.maxLength(120)]],
            projectOwnerUser: [null],
            projectClosedSince: [null, [dateNotInFutureValidator()]],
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
            this.syncClosedProjectClaim();
            this.setFormDisabledState();
          });
        this.lineForm
          .get('projectOwnerUser')
          .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((user: User | null) => {
            if (user) {
              this.lineForm
                .get('projectOwner')
                .setValue(null, { emitEvent: false });
            }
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

  get showClosedProjectClaim(): boolean {
    return this.lineForm?.get('grade')?.value === CLOSED_PROJECT_GRADE_VALUE;
  }

  /**
   * A closed project keeps who holds it and the day it was closed. Other grades
   * drop that claim. The date starts as today when the grade becomes closed.
   */
  private syncClosedProjectClaim() {
    const owner = this.lineForm?.get('projectOwner');
    const ownerUser = this.lineForm?.get('projectOwnerUser');
    const closedSince = this.lineForm?.get('projectClosedSince');
    if (!owner || !ownerUser || !closedSince) {
      return;
    }
    if (!this.showClosedProjectClaim) {
      if (owner.value != null) {
        owner.setValue(null, { emitEvent: false });
      }
      if (ownerUser.value != null) {
        ownerUser.setValue(null, { emitEvent: false });
      }
      if (closedSince.value != null) {
        closedSince.setValue(null, { emitEvent: false });
      }
      return;
    }
    if (!closedSince.value) {
      const now = new Date();
      closedSince.setValue(
        new Date(now.getFullYear(), now.getMonth(), now.getDate()),
        { emitEvent: false },
      );
    }
  }

  setProjectOwnerUser(user: User | null): void {
    this.lineForm.get('projectOwnerUser').setValue(user);
  }

  setProjectOwnerName(name: string | null): void {
    this.lineForm.get('projectOwner').setValue(name || null);
  }

  touchProjectOwner(): void {
    this.lineForm.get('projectOwner').markAsTouched();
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
  public addLineVideoFormControl(video?: Video) {
    (this.lineForm.get('videos') as FormArray).push(
      this.fb.control(
        Video.forLineForm(
          video ?? null,
          this.translocoService.translate(marker('videoTitle')),
        ),
      ),
    );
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
      type: line.type,
      scale: line.gradeScale,
      grade: this.suggestProjectClimbed() ? null : line.authorGradeValue,
      assumedGradeMin: this.suggestProjectClimbed()
        ? null
        : line.assumedGradeMin,
      assumedGradeMax: this.suggestProjectClimbed()
        ? null
        : line.assumedGradeMax,
      color: line.color,
      rating: line.authorRating,
      faYear: line.faYear ? new Date(line.faYear, 6, 15) : null,
      faDate: line.faDate,
      faName: line.faName,
      projectOwner: line.projectOwner,
      projectOwnerUser: line.projectOwnerUser,
      projectClosedSince: line.projectClosedSince,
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
      line.videos = this.lineForm.get('videos').value;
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
      line.projectOwnerUser =
        line.authorGradeValue === CLOSED_PROJECT_GRADE_VALUE
          ? this.lineForm.get('projectOwnerUser').value
          : null;
      line.projectOwner =
        line.authorGradeValue === CLOSED_PROJECT_GRADE_VALUE &&
        !line.projectOwnerUser
          ? this.lineForm.get('projectOwner').value
          : null;
      line.projectClosedSince =
        line.authorGradeValue === CLOSED_PROJECT_GRADE_VALUE
          ? this.lineForm.get('projectClosedSince').value
          : null;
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
      // First-ascent suggestion: create a draft for the open project, then return to it.
      if (this.suggestProjectClimbed() && existing) {
        line.faSuggestionForProjectId = existing.id;
        this.linesService.createLine(line, this.areaSlug).subscribe({
          next: () => {
            this.store.dispatch(
              toastNotification('PROJECT_CLIMBED_MESSAGE_SENT'),
            );
            this.router.navigate([
              '/topo',
              this.cragSlug,
              this.sectorSlug,
              this.areaSlug,
              existing.slug,
            ]);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
        return;
      }
      // Edit an existing line.
      if (existing) {
        line.slug = existing.slug;
        this.linesService.updateLine(line).subscribe({
          next: (line) => {
            this.store.dispatch(toastNotification('LINE_UPDATED'));
            this.router.navigate([
              '/topo',
              this.cragSlug,
              this.sectorSlug,
              this.areaSlug,
              line.slug,
            ]);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      } else {
        // Create a new line. From a topo image, continue by drawing its path.
        this.linesService.createLine(line, this.areaSlug).subscribe({
          next: (createdLine) => {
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
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      }
    } else {
      this.formDirective.markAsTouched();
      (this.lineForm.get('videos') as FormArray).markAllAsTouched();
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
  public get lineVideos(): FormArray {
    return this.lineForm.get('videos') as FormArray;
  }

  public deleteLineVideoControl(index: number) {
    this.lineVideos.removeAt(index);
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
      hideProjects:
        this.suggestProjectClimbed() || this.line()?.ascentCount > 0,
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
