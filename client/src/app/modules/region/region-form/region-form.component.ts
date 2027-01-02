import { Component, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import { WysiwygEditorComponent } from '../../shared/components/wysiwyg-editor/wysiwyg-editor.component';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { Store } from '@ngrx/store';
import { Router } from '@angular/router';
import { UploadService } from '../../../services/crud/upload.service';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { catchError, switchMap } from 'rxjs/operators';
import { of, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { RegionService } from '../../../services/crud/region.service';
import { Region } from '../../../models/region';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { PageTitleService } from '../../../services/core/page-title.service';
import { SingleImageUploadComponent } from '../../shared/forms/controls/single-image-upload/single-image-upload.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  lucideBan,
  lucideCircleQuestionMark,
  lucideSave,
} from '@ng-icons/lucide';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * A component for editing regions.
 */
@Component({
  selector: 'lc-region-form',
  imports: [
    LoadErrorComponent,
    LoadingButtonComponent,
    ReactiveFormsModule,
    WysiwygEditorComponent,
    TranslocoDirective,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    SingleImageUploadComponent,
    HlmButton,
    HlmInput,
    HlmTooltip,
    NgIcon,
  ],
  providers: [
    provideIcons({
      lucideBan,
      lucideCircleQuestionMark,
      lucideSave,
    }),
  ],
  templateUrl: './region-form.component.html',
  styleUrl: './region-form.component.scss',
})
export class RegionFormComponent implements OnInit {
  @ViewChild(FormDirective) formDirective: FormDirective;

  public regionForm: FormGroup;
  public readonly loadingState = signal(LoadingState.INITIAL_LOADING);
  public loadingStates = LoadingState;
  public region: Region;
  /** The data the form needs could not be loaded, so the form is not shown. */
  public readonly loadFailed = signal(false);
  public editMode = false;

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private router = inject(Router);
  private uploadService = inject(UploadService);
  private regionsService = inject(RegionService);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.buildForm();
    this.editMode = true;
    this.setPageTitle();
    this.regionForm.disable();
    this.loadRegion();
  }

  /** Loads the region to edit. Also the retry after a failed load. */
  loadRegion() {
    this.loadFailed.set(false);
    this.regionsService
      .getRegion()
      .pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return of(null);
          }
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return of(null);
          }
          return throwError(() => e);
        }),
      )
      .subscribe((region) => {
        if (!region) {
          return;
        }
        this.region = region;
        this.setFormValue();
        this.loadingState.set(LoadingState.DEFAULT);
      });
  }

  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        marker('region.regionForm.editRegionTitle'),
      ),
    );
  }

  /**
   * Builds the region form.
   */
  private buildForm() {
    this.regionForm = this.fb.group({
      name: ['', [Validators.required, Validators.maxLength(120)]],
      description: [null],
      rules: [null],
      rulesTitle: [null, [Validators.maxLength(255)]],
      image: [null],
    });
  }

  /**
   * Sets the form value based on an input region and enables the form afterward.
   */
  private setFormValue() {
    this.regionForm.enable();
    this.regionForm.patchValue({
      name: this.region.name,
      description: this.region.description,
      rules: this.region.rules,
      rulesTitle: this.region.rulesTitle,
      // No fallback to the instance background image: it would be stored as the region's own image.
      image: this.region.image ?? null,
    });
  }

  /**
   * Cancels the form.
   */
  cancel() {
    this.router.navigate(['/topo']);
  }

  /**
   * Saves the crag and navigates to the crag list.
   */
  public saveRegion() {
    if (this.regionForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const region = new Region();
      region.name = this.regionForm.get('name').value;
      region.description = this.regionForm.get('description').value;
      region.rules = this.regionForm.get('rules').value;
      region.rulesTitle = this.regionForm.get('rulesTitle').value || null;
      region.image = this.regionForm.get('image').value;
      this.uploadService
        .saveFileFocusIfChanged(region.image)
        .pipe(switchMap(() => this.regionsService.updateRegion(region)))
        .subscribe({
          next: () => {
            this.store.dispatch(toastNotification('REGION_UPDATED'));
            this.router.navigate(['/topo']);
            this.loadingState.set(LoadingState.DEFAULT);
          },
          // Without this the form stays disabled on its spinner after a failed save.
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
    } else {
      this.formDirective.markAsTouched();
    }
  }
}
