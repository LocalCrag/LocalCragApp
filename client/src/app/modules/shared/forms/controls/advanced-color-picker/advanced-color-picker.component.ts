import {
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
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

import { Store } from '@ngrx/store';
import { FormDirective } from '../../form.directive';
import { selectInstanceSettingsState } from '../../../../../ngrx/selectors/instance-settings.selectors';

import { FormControlDirective } from '../../form-control.directive';
import { NgxColorsModule } from 'ngx-colors';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'lc-advanced-color-picker',
  imports: [
    TranslocoDirective,
    ReactiveFormsModule,
    FormControlDirective,
    FormDirective,
    NgxColorsModule,
    ...HlmSelectImports,
  ],
  templateUrl: './advanced-color-picker.component.html',
  styleUrl: './advanced-color-picker.component.scss',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AdvancedColorPickerComponent),
      multi: true,
    },
  ],
})
export class AdvancedColorPickerComponent
  implements OnInit, ControlValueAccessor
{
  @ViewChild(FormDirective) formDirective: FormDirective;

  @Input() public id?: string;

  public formControl: NgControl;
  public isDisabled = false;
  public colorForm: FormGroup;
  public readonly isInitalized = signal(false);
  public deferredCalls: (() => any)[] = [];
  public palette = [
    '#ffd811',
    '#ff6811',
    '#f10d0d',
    '#078001',
    '#0e34b2',
    '#ff1ec4',
    '#6402fd',
    '#ffffff',
    '#545454',
    '#000000',
  ];

  public dropdownOptions: { label: string; value: boolean }[] = [];

  private changeHandlers = [];
  private color: string | null = null;
  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private inj = inject(Injector);
  private store = inject(Store);
  private transloco = inject(TranslocoService);

  colorModeLabel = (custom: boolean): string =>
    this.transloco.translate(
      custom
        ? 'advancedColorPicker.customColor'
        : 'advancedColorPicker.globalColor',
    );

  ngOnInit() {
    this.formControl = this.inj.get(NgControl);
    this.store
      .select(selectInstanceSettingsState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceSettings) => {
        this.colorForm = this.fb.group({
          customColor: [instanceSettings.gymMode],
          color: [instanceSettings.arrowColor],
        });
        this.dropdownOptions = [
          { label: this.translateLabel('globalColor'), value: false },
          { label: this.translateLabel('customColor'), value: true },
        ];
        this.colorForm.valueChanges
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe(this.onChange.bind(this));
        this.isInitalized.set(true); // We need some extra initialization as colorForm gets populated asynchronously
        for (const fn of this.deferredCalls) fn();
      });
  }

  private translateLabel(key: string): string {
    // Use Transloco if available, fallback to key
    // This assumes you have a translation pipe or service
    // Replace with your actual translation logic if needed
    return key;
  }

  writeValue(color: string | null) {
    if (!this.isInitalized()) {
      this.deferredCalls.push(() => this.writeValue(color));
      return;
    }

    // A value written by the parent form is no user input. Emitting it would
    // report it back through onChange and mark the parent control as dirty.
    if (color) {
      this.colorForm.patchValue(
        {
          customColor: true,
          color: color,
        },
        { emitEvent: false },
      );
    } else {
      this.colorForm.patchValue(
        {
          customColor: false,
        },
        { emitEvent: false },
      );
    }
  }

  registerOnChange(fn: any) {
    this.changeHandlers.push(fn);
  }

  registerOnTouched(_fn: any) {}

  onChange() {
    if (!this.isInitalized()) {
      this.deferredCalls.push(() => this.onChange());
      return;
    }

    this.color = this.colorForm.get('customColor').value
      ? this.colorForm.get('color').value
      : null;

    for (const handler of this.changeHandlers) {
      handler(this.color);
    }
  }

  setDisabledState(isDisabled: boolean): void {
    if (!this.isInitalized()) {
      this.deferredCalls.push(() => this.setDisabledState(isDisabled));
      return;
    }

    this.isDisabled = isDisabled;
    if (this.isDisabled) this.colorForm.disable({ emitEvent: false });
    else this.colorForm.enable({ emitEvent: false });
  }
}
