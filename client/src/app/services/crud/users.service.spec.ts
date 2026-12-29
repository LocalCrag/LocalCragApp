import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { UserPromotionTargets } from '../../enums/user-promotion-targets';
import { User } from '../../models/user';
import { UserStatistics } from '../../models/user-statistics';
import { UserPage, UsersService } from './users.service';

const userPayload = {
  id: 'u1',
  slug: 'ada-lovelace',
  email: 'ada@example.com',
  firstname: 'Ada',
  lastname: 'Lovelace',
  activated: true,
  moderator: false,
};

function user(): User {
  return User.deserialize(userPayload);
}

describe('UsersService', () => {
  let service: UsersService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UsersService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('uses the server user routes', () => {
    expect(api.users.getModerators()).toMatch(/\/api\/users\/moderators$/);
    expect(api.users.promoteUser('u')).toMatch(/\/api\/users\/u\/promote$/);
    expect(api.users.clearAuthenticator('u')).toMatch(
      /\/api\/users\/u\/authenticator$/,
    );
    expect(api.users.setSuggestionsEnabled('u')).toMatch(
      /\/api\/users\/u\/suggestion-permission$/,
    );
    expect(api.users.resendUserCreateMail('u')).toMatch(
      /\/api\/users\/u\/resend-user-create-mail$/,
    );
    expect(api.account.deleteOwnUser()).toMatch(
      /\/api\/account\/delete-own-user$/,
    );
  });

  it('registers a user with only the sign-up fields', () => {
    const newUser = user();
    newUser.password = 'secret-password';
    service.registerUser(newUser).subscribe();
    const req = httpMock.expectOne(api.users.register());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      firstname: 'Ada',
      lastname: 'Lovelace',
      email: 'ada@example.com',
      password: 'secret-password',
    });
    req.flush(null);
  });

  it('updates the account with only the given proof fields', () => {
    let result: User | undefined;
    service.updateAccount(user()).subscribe((u) => (result = u));
    let req = httpMock.expectOne(api.account.update());
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      firstname: 'Ada',
      lastname: 'Lovelace',
      email: 'ada@example.com',
      avatar: null,
    });
    req.flush(userPayload);
    expect(result).toBeInstanceOf(User);
    expect(result!.fullname).toBe('Ada Lovelace');

    service
      .updateAccount(user(), {
        currentPassword: 'pw',
        secondFactorCode: '123456',
        passkey: { id: 'cred' },
      })
      .subscribe();
    req = httpMock.expectOne(api.account.update());
    expect(req.request.body).toMatchObject({
      currentPassword: 'pw',
      secondFactorCode: '123456',
      passkey: { id: 'cred' },
    });
    req.flush(userPayload);

    service.updateAccount(user(), { currentPassword: '' }).subscribe();
    req = httpMock.expectOne(api.account.update());
    expect(req.request.body).not.toHaveProperty('currentPassword');
    req.flush(userPayload);
  });

  it('sends email change hashes in the body', () => {
    service.changeEmail('hash-1').subscribe();
    const change = httpMock.expectOne(api.account.changeEmail());
    expect(change.request.method).toBe('PUT');
    expect(change.request.body).toEqual({ newEmailHash: 'hash-1' });
    change.flush(null);

    service.cancelEmailChange('hash-2').subscribe();
    const cancel = httpMock.expectOne(api.account.cancelEmailChange());
    expect(cancel.request.method).toBe('PUT');
    expect(cancel.request.body).toEqual({ newEmailHash: 'hash-2' });
    cancel.flush(null);
  });

  it('resends the user create mail', () => {
    service.resendUserCreateMail(user()).subscribe();
    const req = httpMock.expectOne(api.users.resendUserCreateMail('u1'));
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toBeNull();
    req.flush(null);
  });

  it('lists moderators', () => {
    let result: User[] = [];
    service.getModerators().subscribe((u) => (result = u));
    httpMock.expectOne(api.users.getModerators()).flush([userPayload]);
    expect(result[0]).toBeInstanceOf(User);
  });

  it('pages users and leaves out the "all" role and an empty search', () => {
    let page: UserPage | undefined;
    service
      .getUserPage({
        page: 2,
        perPage: 50,
        q: '',
        role: 'all',
        sort: 'lastSeen',
        order: 'desc',
      })
      .subscribe((p) => (page = p));
    const req = httpMock.expectOne((r) => r.url === api.users.getList());
    expect(req.request.method).toBe('GET');
    expect(
      Object.fromEntries(
        req.request.params.keys().map((k) => [k, req.request.params.get(k)]),
      ),
    ).toEqual({ page: '2', perPage: '50', sort: 'lastSeen', order: 'desc' });
    req.flush({ items: [userPayload], hasNext: true, total: 51 });
    expect(page!.items[0]).toBeInstanceOf(User);
    expect(page!.hasNext).toBe(true);
    expect(page!.total).toBe(51);
  });

  it('sends a concrete role and search term', () => {
    service
      .getUserPage({ page: 1, perPage: 20, q: 'ada', role: 'moderator' })
      .subscribe();
    const req = httpMock.expectOne((r) => r.url === api.users.getList());
    expect(req.request.params.get('q')).toBe('ada');
    expect(req.request.params.get('role')).toBe('moderator');
    req.flush({ items: [], hasNext: false, total: 0 });
  });

  it('loads a user by slug', () => {
    let result: User | undefined;
    service.getUser('ada-lovelace').subscribe((u) => (result = u));
    httpMock.expectOne(api.users.getDetail('ada-lovelace')).flush(userPayload);
    expect(result!.routerLink).toBe('/users/ada-lovelace');
  });

  it('clears the authenticator and deletes users by id', () => {
    service.clearAuthenticator(user()).subscribe();
    const clear = httpMock.expectOne(api.users.clearAuthenticator('u1'));
    expect(clear.request.method).toBe('DELETE');
    clear.flush(userPayload);

    service.deleteUser(user()).subscribe();
    const del = httpMock.expectOne(api.users.delete('u1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
  });

  it('deletes the own account with a normalized step-up proof', () => {
    service
      .deleteOwnUser({ password: 'pw', secondFactorCode: ' 123456 ' })
      .subscribe();
    const req = httpMock.expectOne(api.account.deleteOwnUser());
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({
      password: 'pw',
      stepUpCredential: null,
      secondFactorCode: '123456',
    });
    req.flush(null);
  });

  it('promotes users and toggles suggestions', () => {
    service.promoteUser('u1', UserPromotionTargets.MODERATOR).subscribe();
    const promote = httpMock.expectOne(api.users.promoteUser('u1'));
    expect(promote.request.method).toBe('PUT');
    expect(promote.request.body).toEqual({ promotionTarget: 'MODERATOR' });
    promote.flush({ ...userPayload, moderator: true });

    let result: User | undefined;
    service.setSuggestionsEnabled('u1', false).subscribe((u) => (result = u));
    const toggle = httpMock.expectOne(api.users.setSuggestionsEnabled('u1'));
    expect(toggle.request.method).toBe('PUT');
    expect(toggle.request.body).toEqual({ suggestionsEnabled: false });
    toggle.flush({ ...userPayload, suggestionsEnabled: false });
    expect(result!.suggestionsEnabled).toBe(false);
  });

  it('defaults missing grade distributions to empty objects', () => {
    let result: unknown;
    service.getUserGrades('ada-lovelace').subscribe((g) => (result = g));
    httpMock
      .expectOne(api.users.getGrades('ada-lovelace'))
      .flush({ distribution: { BOULDER: { FB: { 10: 1 } } } });
    expect(result).toEqual({
      distribution: { BOULDER: { FB: { 10: 1 } } },
      flashDistribution: {},
    });
  });

  it('deserializes user statistics with defaults', () => {
    let result: UserStatistics | undefined;
    service.getUserStatistics('ada-lovelace').subscribe((s) => (result = s));
    httpMock.expectOne(api.users.getStatistics('ada-lovelace')).flush({});
    expect(result!.ascentsPerYear).toEqual({});
    expect(result!.ascentTotals.total).toBe(0);
  });
});
