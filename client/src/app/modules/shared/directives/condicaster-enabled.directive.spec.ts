import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../../../ngrx/reducers/instance-settings.reducers';
import { CondicasterEnabledDirective } from './condicaster-enabled.directive';

@Component({
  imports: [CondicasterEnabledDirective],
  template: `
    <span *isCondicasterEnabled="true" data-test="enabled"></span>
    <span *isCondicasterEnabled="false" data-test="disabled"></span>
  `,
})
class HostComponent {}

describe('CondicasterEnabledDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let store: MockStore;

  function settings(fields: Partial<InstanceSettingsState>) {
    return {
      instanceSettings: { ...initialInstanceSettingsState, ...fields },
    };
  }

  function render(fields: Partial<InstanceSettingsState>) {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideMockStore({ initialState: settings(fields) })],
    });
    store = TestBed.inject(MockStore);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  }

  function visible(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll(
        '[data-test]',
      ) as NodeListOf<HTMLElement>,
    ).map((element) => element.dataset['test']);
  }

  it('shows the enabled content when CondiCaster is on', () => {
    render({ loaded: true, condicasterEnabled: true });

    expect(visible()).toEqual(['enabled']);
  });

  it('shows the disabled content when CondiCaster is off', () => {
    render({ loaded: true, condicasterEnabled: false });

    expect(visible()).toEqual(['disabled']);
  });

  it('treats unloaded settings as disabled', () => {
    render({ loaded: false, condicasterEnabled: true });

    expect(visible()).toEqual(['disabled']);
  });

  it('switches once the settings load', () => {
    render({ loaded: false, condicasterEnabled: false });

    store.setState(settings({ loaded: true, condicasterEnabled: true }));
    fixture.detectChanges();

    expect(visible()).toEqual(['enabled']);
  });
});
