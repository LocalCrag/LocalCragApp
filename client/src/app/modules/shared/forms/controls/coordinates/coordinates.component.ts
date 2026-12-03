import {
  AfterViewInit,
  booleanAttribute,
  Component,
  DestroyRef,
  forwardRef,
  inject,
  Injector,
  Input,
  OnInit,
  ViewChild,
  signal,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormBuilder,
  FormGroup,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
} from '@angular/forms';
import { Coordinates } from '../../../../../interfaces/coordinates.interface';
import { provideIcons } from '@ng-icons/core';
import { lucideMapPin } from '@ng-icons/lucide';
import { TranslocoDirective } from '@jsverse/transloco';
import { HlmAlert } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { latValidator } from '../../../../../utility/validators/lat.validator';
import { lngValidator } from '../../../../../utility/validators/lng.validator';

import { FormDirective } from '../../form.directive';

import { ControlGroupDirective } from '../../control-group.directive';
import { FormControlDirective } from '../../form-control.directive';
import { IfErrorDirective } from '../../if-error.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoadingButtonComponent } from '../../../components/loading-button/loading-button.component';

@Component({
  selector: 'lc-coordinates',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    ReactiveFormsModule,
    HlmInput,
    HlmAlert,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
  templateUrl: './coordinates.component.html',
  styleUrl: './coordinates.component.scss',
  providers: [
    provideIcons({ lucideMapPin }),
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CoordinatesComponent),
      multi: true,
    },
  ],
})
export class CoordinatesComponent
  implements OnInit, ControlValueAccessor, AfterViewInit
{
  /** Prefix for input element ids when multiple instances are on one page. */
  @Input() idPrefix = '';
  /** Icon-only location button, for dialogs where the labeled button wraps. */
  @Input({ transform: booleanAttribute }) compact = false;

  @ViewChild(FormDirective) formDirective: FormDirective;

  public formControl: NgControl;
  public isDisabled = false;
  public coordinatesForm: FormGroup;
  public readonly positionLoading = signal(false);
  public readonly accuracy = signal<number | null>(null);
  public readonly coordinatesLoadingSuccess = signal(false);
  public readonly coordinatesLoadingError = signal(false);

  private coordinates: Coordinates;
  private fetchFinishTime: number;
  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private inj = inject(Injector);

  public get latInputId(): string {
    return `${this.idPrefix}lat`;
  }

  public get lngInputId(): string {
    return `${this.idPrefix}lng`;
  }

  public get locationButtonId(): string {
    return `${this.idPrefix}get-location-button`;
  }

  private buildForm() {
    this.coordinatesForm = this.fb.group({
      lat: [null, [latValidator()]],
      lng: [null, [lngValidator()]],
    });
  }

  /**
   * Initializes the uploader component.
   */
  ngOnInit() {
    this.formControl = this.inj.get(NgControl);
    this.buildForm();
    this.applyDisabledState();
    this.coordinatesForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.onChange();
      });
  }

  ngAfterViewInit() {
    this.formControl.control.setValidators([this.validate.bind(this)]);
    this.formControl.control.updateValueAndValidity();
  }

  /**
   * Registers the onChange method for the ControlValueAccessor.
   *
   * @param fn Function to call on change.
   */
  registerOnChange(fn: any): void {
    this.propagateChange = fn;
  }

  /**
   * Used by the formControl to write a value to the native formControl or any custom value.
   *
   * @param coordinates Coordinates value to write.
   */
  writeValue(coordinates: Coordinates): void {
    this.coordinates = coordinates;
    this.coordinatesForm.patchValue(
      {
        lat: coordinates?.lat ?? null,
        lng: coordinates?.lng ?? null,
      },
      { emitEvent: false },
    );
    if (this.coordinatesForm.invalid) {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Not implemented but needed for the interface.
   */
  registerOnTouched(_fn: any): void {}

  /**
   * Function is replaced in registerOnChange.
   */
  propagateChange = (_: any) => {};

  validate() {
    return this.coordinatesForm.invalid
      ? {
          invalid: true,
        }
      : null;
  }

  /**
   * Emits internal value when it changes.
   */
  onChange() {
    if (
      this.coordinatesForm.valid &&
      this.coordinatesForm.get('lat').value &&
      this.coordinatesForm.get('lng').value
    ) {
      this.coordinates = {
        lat: Number(this.coordinatesForm.get('lat').value),
        lng: Number(this.coordinatesForm.get('lng').value),
      };
    } else {
      this.coordinates = null;
    }
    this.propagateChange(this.coordinates);
  }

  /**
   * Sets the disabled state of the component.
   *
   * @param isDisabled Disabled state.
   */
  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
    this.applyDisabledState();
  }

  private applyDisabledState(): void {
    if (!this.coordinatesForm || this.positionLoading()) {
      return;
    }
    if (this.isDisabled) {
      this.coordinatesForm.disable({ emitEvent: false });
    } else {
      this.coordinatesForm.enable({ emitEvent: false });
    }
  }

  getGeoLocation() {
    this.coordinatesForm.get('lat').setValue(null);
    this.coordinatesForm.get('lng').setValue(null);
    this.coordinatesLoadingSuccess.set(false);
    this.coordinatesLoadingError.set(false);
    this.accuracy.set(null);
    if (navigator.geolocation) {
      this.positionLoading.set(true);
      this.coordinatesForm.disable();
      this.fetchFinishTime = Date.now() + 30000;
      this.fetchGeoLocationLoop();
    } else {
      this.coordinatesLoadingError.set(true);
    }
  }

  private fetchGeoLocationLoop() {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const accuracy = this.accuracy();
        if (!accuracy || Math.round(position.coords.accuracy) < accuracy) {
          this.coordinatesForm.get('lat').setValue(position.coords.latitude);
          this.coordinatesForm.get('lng').setValue(position.coords.longitude);
          this.accuracy.set(Math.round(position.coords.accuracy));
        }
        this.coordinatesLoadingSuccess.set(true);
        if (Date.now() < this.fetchFinishTime && this.accuracy() > 5) {
          this.fetchGeoLocationLoop();
        } else {
          this.finishFetchingGeoLocation();
        }
      },
      () => {
        if (this.coordinatesLoadingSuccess()) {
          // If we already have a position, errors don't matter
          this.finishFetchingGeoLocation();
        } else {
          this.coordinatesLoadingError.set(true);
          this.positionLoading.set(false);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 5000,
      },
    );
  }

  private finishFetchingGeoLocation() {
    this.positionLoading.set(false);
    this.applyDisabledState();
    if (!this.isDisabled) {
      this.onChange();
    }
  }
}
