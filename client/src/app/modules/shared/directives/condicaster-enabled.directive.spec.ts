import { Component, signal } from '@angular/core';
import { Observable } from 'rxjs';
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
  imports: [CondicasterEnabledDirective, RenderProbeComponent],
  template: `<lc-render-probe *isCondicasterEnabled="expected()" />`,
})
class ResetHostComponent {
  readonly expected = signal(true);
}

describe('CondicasterEnabledDirective subscriptions', () => {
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
              loaded: true,
              condicasterEnabled: true,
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
        loaded: true,
        condicasterEnabled: true,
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
