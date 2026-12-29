import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { User } from '../../models/user';
import { stepUpBody, TwoFactorService } from './two-factor.service';

const userPayload = {
  id: 'u1',
  slug: 'ada',
  firstname: 'Ada',
  lastname: 'Lovelace',
  totpEnabled: true,
  emailTwoFactorEnabled: false,
};

describe('stepUpBody', () => {
  it('fills missing proofs with null and trims the code', () => {
    expect(stepUpBody({})).toEqual({
      password: null,
      stepUpCredential: null,
      secondFactorCode: null,
    });
    expect(stepUpBody({ password: 'pw', secondFactorCode: ' 12 34 ' })).toEqual(
      {
        password: 'pw',
        stepUpCredential: null,
        secondFactorCode: '12 34',
      },
    );
    expect(stepUpBody({ secondFactorCode: '  ' }).secondFactorCode).toBeNull();
  });

  it('drops extra fields', () => {
    expect(
      Object.keys(
        stepUpBody({ password: 'pw', currentCode: '1' } as never),
      ).sort(),
    ).toEqual(['password', 'secondFactorCode', 'stepUpCredential']);
  });
});

describe('TwoFactorService', () => {
  let service: TwoFactorService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TwoFactorService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('uses the server two-factor routes', () => {
    expect(api.account.totp()).toMatch(/\/api\/account\/two-factor\/totp$/);
    expect(api.account.totpConfirm()).toMatch(
      /\/api\/account\/two-factor\/totp\/confirm$/,
    );
    expect(api.account.emailTwoFactor()).toMatch(
      /\/api\/account\/two-factor\/email$/,
    );
    expect(api.account.emailTwoFactorConfirm()).toMatch(
      /\/api\/account\/two-factor\/email\/confirm$/,
    );
    expect(api.account.stepUpEmailCode()).toMatch(
      /\/api\/account\/two-factor\/step-up\/email$/,
    );
  });

  it('starts TOTP setup with empty proofs by default', () => {
    service.startTotp().subscribe();
    const req = httpMock.expectOne(api.account.totp());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      password: null,
      stepUpCredential: null,
      secondFactorCode: null,
      currentCode: null,
    });
    req.flush({ secret: 's', otpauthUri: 'otpauth://', qrCode: 'data:' });
  });

  it('confirms TOTP with the code and current code', () => {
    let result: User | undefined;
    service
      .confirmTotp('111111', { password: 'pw', currentCode: '222222' })
      .subscribe((u) => (result = u));
    const req = httpMock.expectOne(api.account.totpConfirm());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      code: '111111',
      password: 'pw',
      stepUpCredential: null,
      secondFactorCode: null,
      currentCode: '222222',
    });
    req.flush(userPayload);
    expect(result).toBeInstanceOf(User);
    expect(result!.totpEnabled).toBe(true);
  });

  it('disables TOTP with the proof in the DELETE body', () => {
    service.disableTotp({ stepUpCredential: { id: 'c' } }).subscribe();
    const req = httpMock.expectOne(api.account.totp());
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({
      password: null,
      stepUpCredential: { id: 'c' },
      secondFactorCode: null,
      currentCode: null,
    });
    req.flush({ ...userPayload, totpEnabled: false });
  });

  it('starts, confirms and disables email codes', () => {
    service.startEmail().subscribe();
    const start = httpMock.expectOne(
      (r) => r.method === 'POST' && r.url === api.account.emailTwoFactor(),
    );
    expect(start.request.body).toEqual({});
    start.flush({ message: 'sent' });

    let confirmed: User | undefined;
    service.confirmEmail('333333').subscribe((u) => (confirmed = u));
    const confirm = httpMock.expectOne(api.account.emailTwoFactorConfirm());
    expect(confirm.request.body).toEqual({ code: '333333' });
    confirm.flush({ ...userPayload, emailTwoFactorEnabled: true });
    expect(confirmed!.emailTwoFactorEnabled).toBe(true);

    service
      .disableEmail({ password: 'pw', secondFactorCode: '444444' })
      .subscribe();
    const disable = httpMock.expectOne(
      (r) => r.method === 'DELETE' && r.url === api.account.emailTwoFactor(),
    );
    expect(disable.request.body).toEqual({
      password: 'pw',
      stepUpCredential: null,
      secondFactorCode: '444444',
    });
    disable.flush(userPayload);
  });

  it('requests a step-up email code', () => {
    service.sendStepUpCode().subscribe();
    const req = httpMock.expectOne(api.account.stepUpEmailCode());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({ message: 'sent' });
  });
});
