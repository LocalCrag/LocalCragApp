import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { LoginResponse } from '../../models/login-response';
import { User } from '../../models/user';
import { PasskeyService } from './passkey.service';

const userPayload = {
  id: 'u1',
  slug: 'ada',
  firstname: 'Ada',
  lastname: 'Lovelace',
  hasPassword: false,
};

describe('PasskeyService', () => {
  let service: PasskeyService;
  let httpMock: HttpTestingController;
  let api: ApiService;
  const credential = { id: 'cred-1', type: 'public-key' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PasskeyService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('uses the server passkey routes', () => {
    expect(api.auth.passkeys()).toMatch(/\/api\/passkeys$/);
    expect(api.auth.passkey('p1')).toMatch(/\/api\/passkeys\/p1$/);
    expect(api.auth.passkeyLoginOptions()).toMatch(
      /\/api\/passkeys\/login\/options$/,
    );
    expect(api.auth.passkeySignupVerify()).toMatch(
      /\/api\/passkeys\/signup\/verify$/,
    );
    expect(api.account.removePassword()).toMatch(/\/api\/account\/password$/);
  });

  it('requests login options and verifies the login', () => {
    service.loginOptions().subscribe();
    const options = httpMock.expectOne(api.auth.passkeyLoginOptions());
    expect(options.request.method).toBe('POST');
    expect(options.request.body).toEqual({});
    options.flush({ challenge: 'abc' });

    let result: LoginResponse | undefined;
    service.loginVerify(credential).subscribe((r) => (result = r));
    const verify = httpMock.expectOne(api.auth.passkeyLoginVerify());
    expect(verify.request.body).toEqual({ credential });
    verify.flush({ message: 'ok', user: userPayload });
    expect(result).toBeInstanceOf(LoginResponse);
    expect(result!.user).toBeInstanceOf(User);
  });

  it('sends null proofs and trims the second-factor code for register options', () => {
    service.registerOptions().subscribe();
    let req = httpMock.expectOne(api.auth.passkeyRegisterOptions());
    expect(req.request.body).toEqual({
      password: null,
      secondFactorCode: null,
    });
    req.flush({});

    service.registerOptions('pw', ' 123456 ').subscribe();
    req = httpMock.expectOne(api.auth.passkeyRegisterOptions());
    expect(req.request.body).toEqual({
      password: 'pw',
      secondFactorCode: '123456',
    });
    req.flush({});

    service.registerOptions('pw', '   ').subscribe();
    req = httpMock.expectOne(api.auth.passkeyRegisterOptions());
    expect(req.request.body.secondFactorCode).toBeNull();
    req.flush({});
  });

  it('verifies a registration with the step-up proof', () => {
    service
      .registerVerify(credential, 'Laptop', {
        stepUpCredential: { id: 'old' },
      })
      .subscribe();
    const req = httpMock.expectOne(api.auth.passkeyRegisterVerify());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      credential,
      name: 'Laptop',
      password: null,
      stepUpCredential: { id: 'old' },
    });
    req.flush({ id: 'p1', name: 'Laptop' });
  });

  it('lists, renames and deletes passkeys', () => {
    service.list().subscribe();
    const list = httpMock.expectOne(api.auth.passkeys());
    expect(list.request.method).toBe('GET');
    list.flush([]);

    service.rename('p1', 'Phone').subscribe();
    const rename = httpMock.expectOne(api.auth.passkey('p1'));
    expect(rename.request.method).toBe('PATCH');
    expect(rename.request.body).toEqual({ name: 'Phone' });
    rename.flush({ id: 'p1', name: 'Phone' });

    service.delete('p1', { password: 'pw' }).subscribe();
    const del = httpMock.expectOne(api.auth.passkey('p1'));
    expect(del.request.method).toBe('DELETE');
    expect(del.request.body).toEqual({
      password: 'pw',
      stepUpCredential: null,
      secondFactorCode: null,
    });
    del.flush(null);
  });

  it('signs up with a passkey', () => {
    const profile = { firstname: 'Ada', lastname: 'L', email: 'a@x.org' };
    service.signupOptions(profile).subscribe();
    const options = httpMock.expectOne(api.auth.passkeySignupOptions());
    expect(options.request.body).toEqual(profile);
    options.flush({});

    service.signupVerify(credential, 'Laptop').subscribe();
    const verify = httpMock.expectOne(api.auth.passkeySignupVerify());
    expect(verify.request.body).toEqual({ credential, name: 'Laptop' });
    verify.flush({ message: 'ok' });
  });

  it('removes the password and returns the updated user', () => {
    let result: User | undefined;
    service.removePassword('pw', '654321').subscribe((u) => (result = u));
    const req = httpMock.expectOne(api.account.removePassword());
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({
      password: 'pw',
      stepUpCredential: null,
      secondFactorCode: '654321',
    });
    req.flush(userPayload);
    expect(result).toBeInstanceOf(User);
    expect(result!.hasPassword).toBe(false);
  });
});
