import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { GymModeDirective } from './gym-mode.directive';

@Component({
  imports: [GymModeDirective],
  template: `
    <span *isGymMode="true" data-test="gym"></span>
    <span *isGymMode="false" data-test="outdoor"></span>
  `,
})
class HostComponent {}

describe('GymModeDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let store: MockStore;

  function settings(gymMode: boolean) {
    return {
      instanceSettings: { ...initialInstanceSettingsState, gymMode },
    };
  }

  function render(gymMode: boolean) {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideMockStore({ initialState: settings(gymMode) })],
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

  it('shows gym content in gym mode', () => {
    render(true);

    expect(visible()).toEqual(['gym']);
  });

  it('shows outdoor content outside gym mode', () => {
    render(false);

    expect(visible()).toEqual(['outdoor']);
  });

  it('switches when the setting changes', () => {
    render(false);

    store.setState(settings(true));
    fixture.detectChanges();

    expect(visible()).toEqual(['gym']);
  });
});
