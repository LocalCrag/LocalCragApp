import { Component, signal } from '@angular/core';
import { Observable } from 'rxjs';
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

@Component({
  selector: 'lc-render-probe',
  template: '',
})
class RenderProbeComponent {
  static renders = 0;

  constructor() {
    RenderProbeComponent.renders++;
  }
}

@Component({
  imports: [GymModeDirective, RenderProbeComponent],
  template: `<lc-render-probe *isGymMode="expected()" />`,
})
class ResetHostComponent {
  readonly expected = signal(true);
}

describe('GymModeDirective subscriptions', () => {
  let fixture: ComponentFixture<ResetHostComponent>;
  let store: MockStore;
  let activeSubscriptions: number;

  beforeEach(() => {
    RenderProbeComponent.renders = 0;
    activeSubscriptions = 0;
    TestBed.configureTestingModule({
      imports: [ResetHostComponent],
      providers: [
        provideMockStore({
          initialState: {
            instanceSettings: {
              ...initialInstanceSettingsState,
              gymMode: true,
            },
          },
        }),
      ],
    });
    store = TestBed.inject(MockStore);
    const select = store.select.bind(store);
    vi.spyOn(store, 'select').mockImplementation(
      (...args: Parameters<MockStore['select']>) =>
        new Observable((subscriber) => {
          activeSubscriptions++;
          const subscription = (
            select(...args) as Observable<unknown>
          ).subscribe(subscriber);
          return () => {
            activeSubscriptions--;
            subscription.unsubscribe();
          };
        }),
    );
    fixture = TestBed.createComponent(ResetHostComponent);
    fixture.detectChanges();
  });

  it('keeps one subscription when the input is set again', () => {
    fixture.componentInstance.expected.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('lc-render-probe')).toBeNull();

    fixture.componentInstance.expected.set(true);
    fixture.detectChanges();

    expect(activeSubscriptions).toBe(1);
    expect(
      fixture.nativeElement.querySelectorAll('lc-render-probe'),
    ).toHaveLength(1);
    expect(RenderProbeComponent.renders).toBe(2);
  });

  it('does not render again when the store emits the same value', () => {
    store.setState({
      instanceSettings: {
        ...initialInstanceSettingsState,
        gymMode: true,
        instanceName: 'Renamed',
      },
    });
    fixture.detectChanges();

    expect(RenderProbeComponent.renders).toBe(1);
  });

  it('stops listening to the store once destroyed', () => {
    expect(activeSubscriptions).toBe(1);

    fixture.destroy();

    expect(activeSubscriptions).toBe(0);
  });
});
