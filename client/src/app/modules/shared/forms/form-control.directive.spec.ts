import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { ControlGroupDirective } from './control-group.directive';
import { ControlGroupService } from './control-group.service';
import { FormControlDirective } from './form-control.directive';
import { FormDirective } from './form.directive';

@Component({
  imports: [
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
  ],
  template: `
    <form [formGroup]="form" lcForm>
      @if (shown()) {
        <div lcControlGroup>
          <input formControlName="name" lcFormControl />
        </div>
      }
    </form>
  `,
})
class HostComponent {
  readonly shown = signal(true);
  readonly form = new FormGroup({ name: new FormControl('') });
}

describe('lcFormControl', () => {
  let fixture: ComponentFixture<HostComponent>;
  let disabledStateChange: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    disabledStateChange = vi.spyOn(
      ControlGroupService.prototype,
      'onDisabledStateChange',
    );
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => disabledStateChange.mockRestore());

  it('reports status changes of its control to the control group', () => {
    disabledStateChange.mockClear();

    fixture.componentInstance.form.controls.name.disable();

    expect(disabledStateChange).toHaveBeenCalled();
  });

  it('stops listening to the control of the parent form when it is removed', () => {
    const control = fixture.componentInstance.form.controls.name;
    const touched: boolean[] = [];
    fixture.debugElement
      .query(By.directive(ControlGroupDirective))
      .injector.get(ControlGroupService)
      .controlElementTouchedChanges()
      .subscribe((value) => touched.push(value));

    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    disabledStateChange.mockClear();

    // The form and its control live on without the input.
    control.disable();
    control.enable();
    control.markAsTouched();

    expect(disabledStateChange).not.toHaveBeenCalled();
    expect(touched).toEqual([]);
  });
});
