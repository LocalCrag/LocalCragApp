import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { selectInstanceSettingsState } from '../../../../../ngrx/selectors/instance-settings.selectors';
import { AdvancedColorPickerComponent } from './advanced-color-picker.component';

@Component({
  imports: [ReactiveFormsModule, AdvancedColorPickerComponent],
  template: `<lc-advanced-color-picker [formControl]="control" />`,
})
class HostComponent {
  control = new FormControl<string | null>(null);
}

describe('AdvancedColorPickerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function picker(): AdvancedColorPickerComponent {
    return fixture.debugElement.query(
      By.directive(AdvancedColorPickerComponent),
    ).componentInstance;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            {
              selector: selectInstanceSettingsState,
              value: { gymMode: true, arrowColor: '#ffd811' },
            },
          ],
        }),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  it('leaves the parent control pristine when it is loaded without a color', () => {
    fixture.detectChanges();

    expect(picker().colorForm.get('customColor').value).toBe(false);
    expect(host.control.value).toBeNull();
    expect(host.control.dirty).toBe(false);
  });

  it('leaves the parent control pristine when a color is written to it', () => {
    fixture.detectChanges();
    host.control.setValue('#078001');
    fixture.detectChanges();

    expect(picker().colorForm.value).toEqual({
      customColor: true,
      color: '#078001',
    });
    expect(host.control.value).toBe('#078001');
    expect(host.control.dirty).toBe(false);
  });

  it('leaves the parent control pristine when it is disabled and enabled', () => {
    fixture.detectChanges();
    host.control.disable();
    host.control.enable();

    expect(host.control.dirty).toBe(false);
  });

  it('reports a color picked by the user and marks the parent control dirty', () => {
    fixture.detectChanges();
    picker().colorForm.get('customColor').setValue(true);

    expect(host.control.value).toBe('#ffd811');
    expect(host.control.dirty).toBe(true);
  });

  it('stops following the instance settings once it is destroyed', () => {
    fixture.detectChanges();
    const component = picker();
    const form = component.colorForm;
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceSettingsState, {
      gymMode: false,
      arrowColor: '#000000',
    } as never);
    store.refreshState();

    expect(component.colorForm).toBe(form);
  });
});
