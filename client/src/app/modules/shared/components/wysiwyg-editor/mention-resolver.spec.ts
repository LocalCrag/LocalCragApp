import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import type { Mock } from 'vitest';
import { Crag } from '../../../../models/crag';
import { Searchable } from '../../../../models/searchable';
import { User } from '../../../../models/user';
import { selectCurrentUser } from '../../../../ngrx/selectors/auth.selectors';
import { MentionResolver } from './mention-resolver';
import { MENTION_MISSING_PATH } from './wysiwyg-mention';

const CRAG_ID = '11111111-1111-4111-8111-111111111111';

describe('MentionResolver', () => {
  let http: HttpTestingController;
  let store: MockStore;
  let navigateByUrl: Mock;
  let button: HTMLButtonElement;

  function found(): Searchable {
    const searchable = new Searchable();
    searchable.crag = Object.assign(new Crag(), {
      id: CRAG_ID,
      slug: 'secret-crag',
      routerLink: '/topo/secret-crag',
    });
    return searchable;
  }

  function expectLookup() {
    return http.expectOne((request) => request.url.endsWith(`/${CRAG_ID}`));
  }

  function logIn() {
    store.overrideSelector(selectCurrentUser, new User());
    store.refreshState();
  }

  beforeEach(() => {
    navigateByUrl = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
    vi.spyOn(Searchable, 'deserialize').mockImplementation(found);
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(MockStore);
    TestBed.inject(MentionResolver).start();
    button = document.createElement('button');
    button.setAttribute('data-mention-type', 'crag');
    button.setAttribute('data-mention-id', CRAG_ID);
    document.body.appendChild(button);
  });

  afterEach(() => {
    button.remove();
    http.verify();
    vi.restoreAllMocks();
  });

  it('remembers a resolved mention for the second click', () => {
    button.click();
    expectLookup().flush({});
    button.click();

    http.expectNone(() => true);
    expect(navigateByUrl).toHaveBeenCalledTimes(2);
    expect(navigateByUrl.mock.calls[0][0]).toContain('secret-crag');
    expect(navigateByUrl.mock.calls[1][0]).toContain('secret-crag');
  });

  it('remembers a missing mention for the second click', () => {
    button.click();
    expectLookup().flush(null, { status: 404, statusText: 'Not Found' });
    button.click();

    http.expectNone(() => true);
    expect(navigateByUrl.mock.calls).toEqual([
      [MENTION_MISSING_PATH],
      [MENTION_MISSING_PATH],
    ]);
  });

  it('looks a missing mention up again after the user logged in', () => {
    button.click();
    expectLookup().flush(null, { status: 404, statusText: 'Not Found' });
    expect(navigateByUrl).toHaveBeenLastCalledWith(MENTION_MISSING_PATH);

    logIn();
    button.click();
    expectLookup().flush({});

    expect(navigateByUrl.mock.calls[1][0]).toContain('secret-crag');
  });

  it('does not remember an answer that was requested before the login', () => {
    button.click();
    const lookup = expectLookup();
    logIn();
    lookup.flush(null, { status: 404, statusText: 'Not Found' });

    button.click();
    expectLookup().flush({});

    expect(navigateByUrl.mock.calls[1][0]).toContain('secret-crag');
  });

  it('stops listening for clicks when it is destroyed', () => {
    TestBed.resetTestingModule();
    button.click();

    expect(navigateByUrl).not.toHaveBeenCalled();
  });
});
