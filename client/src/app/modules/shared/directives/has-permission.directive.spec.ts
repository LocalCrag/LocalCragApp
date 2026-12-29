import { Component, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { User } from '../../../models/user';
import {
  AuthState,
  initialAuthState,
} from '../../../ngrx/reducers/auth.reducers';
import {
  InstanceSettingsState,
  initialInstanceSettingsState,
} from '../../../ngrx/reducers/instance-settings.reducers';
import { HasPermissionDirective } from './has-permission.directive';

@Component({
  imports: [HasPermissionDirective],
  template: `
    <span *isSuperadmin="true" data-test="superadmin"></span>
    <span *isSuperadmin="false" data-test="not-superadmin"></span>
    <span *isAdmin="true" data-test="admin"></span>
    <span *isAdmin="false" data-test="not-admin"></span>
    <span *isModerator="true" data-test="moderator"></span>
    <span *isModerator="false" data-test="not-moderator"></span>
    <span *isMember="true" data-test="member"></span>
    <span *isMember="false" data-test="not-member"></span>
    <span *isLoggedIn="true" data-test="logged-in"></span>
    <span *isLoggedIn="false" data-test="not-logged-in"></span>
    <span *isLoggedOut="true" data-test="logged-out"></span>
    <span *isLoggedOut="false" data-test="not-logged-out"></span>
    <span *canSuggest="true" data-test="can-suggest"></span>
    <span *canSuggest="false" data-test="cannot-suggest"></span>
    <span *canContributeTopo="true" data-test="can-contribute"></span>
    <span *canContributeTopo="false" data-test="cannot-contribute"></span>
    <span *isOwnUser="owner()" data-test="own-user"></span>
  `,
})
class HostComponent {
  readonly owner = signal<User | null>(null);
}

function user(fields: Partial<User> = {}): User {
  return Object.assign(new User(), {
    id: 'user-1',
    superadmin: false,
    admin: false,
    moderator: false,
    member: false,
    suggestionsEnabled: false,
    ...fields,
  });
}

describe('HasPermissionDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let store: MockStore;

  function state(
    auth: Partial<AuthState>,
    settings: Partial<InstanceSettingsState> = {},
  ) {
    return {
      auth: { ...initialAuthState, authResolved: true, ...auth },
      instanceSettings: {
        ...initialInstanceSettingsState,
        loaded: true,
        ...settings,
      },
    };
  }

  function render(
    auth: Partial<AuthState>,
    settings: Partial<InstanceSettingsState> = {},
  ) {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideMockStore({ initialState: state(auth, settings) })],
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

  function expectVisible(markers: string[]) {
    expect(visible().sort()).toEqual([...markers].sort());
  }

  it('shows only the logged-out content to a visitor', () => {
    render({ user: null });

    expectVisible([
      'not-superadmin',
      'not-admin',
      'not-moderator',
      'not-member',
      'not-logged-in',
      'logged-out',
      'cannot-suggest',
      'cannot-contribute',
    ]);
  });

  it('shows the logged-in content to a user without roles', () => {
    render({ user: user() });

    expectVisible([
      'not-superadmin',
      'not-admin',
      'not-moderator',
      'not-member',
      'logged-in',
      'not-logged-out',
      'cannot-suggest',
      'cannot-contribute',
    ]);
  });

  it.each([
    ['superadmin', 'not-superadmin'],
    ['admin', 'not-admin'],
    ['member', 'not-member'],
  ] as const)('shows %s content to that role only', (role, negated) => {
    render({ user: user({ [role]: true }) });

    expect(visible()).toContain(role);
    expect(visible()).not.toContain(negated);
  });

  it('lets a moderator contribute topo but not suggest', () => {
    render(
      { user: user({ moderator: true, suggestionsEnabled: true }) },
      { suggestionsEnabled: true },
    );

    expect(visible()).toEqual(
      expect.arrayContaining(['moderator', 'can-contribute', 'cannot-suggest']),
    );
    expect(visible()).not.toContain('not-moderator');
  });

  it('lets a user with suggestions enabled suggest and contribute', () => {
    render(
      { user: user({ suggestionsEnabled: true }) },
      { suggestionsEnabled: true },
    );

    expect(visible()).toEqual(
      expect.arrayContaining(['can-suggest', 'can-contribute']),
    );
  });

  it('hides suggestions in gym mode', () => {
    render(
      { user: user({ suggestionsEnabled: true }) },
      { suggestionsEnabled: true, gymMode: true },
    );

    expect(visible()).toEqual(
      expect.arrayContaining(['cannot-suggest', 'cannot-contribute']),
    );
  });

  it('shows own-user content only for the logged-in user', () => {
    render({ user: user({ id: 'me' }) });

    expect(visible()).not.toContain('own-user');

    fixture.componentInstance.owner.set(user({ id: 'someone-else' }));
    fixture.detectChanges();
    expect(visible()).not.toContain('own-user');

    fixture.componentInstance.owner.set(user({ id: 'me' }));
    fixture.detectChanges();
    expect(visible()).toContain('own-user');
  });

  it('updates the view when the user logs in and out', () => {
    render({ user: null });

    store.setState(state({ user: user({ admin: true }) }));
    fixture.detectChanges();
    expect(visible()).toEqual(expect.arrayContaining(['admin', 'logged-in']));
    expect(visible()).not.toContain('logged-out');

    store.setState(state({ user: null }));
    fixture.detectChanges();
    expect(visible()).toEqual(
      expect.arrayContaining(['not-admin', 'logged-out']),
    );
    expect(visible()).not.toContain('admin');
  });

  it('renders the content once even when the state emits again', () => {
    render({ user: user({ admin: true }) });

    store.setState(state({ user: user({ admin: true, member: true }) }));
    fixture.detectChanges();

    expect(visible().filter((marker) => marker === 'admin')).toHaveLength(1);
  });

  it('hides own-user content when the user input is cleared', () => {
    render({ user: user({ id: 'me' }) });
    fixture.componentInstance.owner.set(user({ id: 'me' }));
    fixture.detectChanges();
    expect(visible()).toContain('own-user');

    fixture.componentInstance.owner.set(null);
    fixture.detectChanges();

    expect(visible()).not.toContain('own-user');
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
  imports: [HasPermissionDirective, RenderProbeComponent],
  template: `
    <lc-render-probe *isOwnUser="owner()" />
    <lc-render-probe *isAdmin="admin()" />
  `,
})
class ResetHostComponent {
  readonly owner = signal<User | null>(null);
  readonly admin = signal(true);
}

describe('HasPermissionDirective subscriptions', () => {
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
            auth: {
              ...initialAuthState,
              authResolved: true,
              user: user({ id: 'me', admin: true }),
            },
            instanceSettings: initialInstanceSettingsState,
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

  it('keeps one subscription and one render when inputs are set again', () => {
    fixture.componentInstance.owner.set(user({ id: 'me' }));
    fixture.detectChanges();
    fixture.componentInstance.owner.set(user({ id: 'me', member: true }));
    fixture.detectChanges();
    fixture.componentInstance.admin.set(false);
    fixture.detectChanges();
    fixture.componentInstance.admin.set(true);
    fixture.detectChanges();

    expect(activeSubscriptions).toBe(2);
    expect(
      fixture.nativeElement.querySelectorAll('lc-render-probe'),
    ).toHaveLength(2);
    // Admin content: first render plus the re-show after the false/true toggle.
    // Own-user content: rendered once although the user input was set twice.
    expect(RenderProbeComponent.renders).toBe(3);
  });

  it('does not render again when the store emits the same permission', () => {
    const renders = RenderProbeComponent.renders;

    store.setState({
      auth: {
        ...initialAuthState,
        authResolved: true,
        user: user({ id: 'me', admin: true, member: true }),
      },
      instanceSettings: initialInstanceSettingsState,
    });
    fixture.detectChanges();

    expect(RenderProbeComponent.renders).toBe(renders);
  });

  it('stops listening to the store once destroyed', () => {
    expect(activeSubscriptions).toBe(2);

    fixture.destroy();

    expect(activeSubscriptions).toBe(0);
  });
});
