import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { ApiService } from '../core/api.service';
import { AuthCrudService } from './auth-crud.service';

describe('AuthCrudService activation', () => {
  const token = 'activation-token-123';
  let httpMock: HttpTestingController;
  let api: ApiService;
  let service: AuthCrudService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [ApiService, AuthCrudService],
    });
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
    service = TestBed.inject(AuthCrudService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('sends the token for the details lookup in the body, not the URL', () => {
    service.activationDetails(token).subscribe();
    const req = httpMock.expectOne(api.auth.activationDetails());
    expect(req.request.method).toBe('POST');
    expect(req.request.url).not.toContain(token);
    expect(req.request.body).toEqual({ activationHash: token });
    req.flush({ hasPassword: true });
  });

  it('sends the token for password activation in the body, not the URL', () => {
    service.activateAccount(token, 'a@example.com', 'secret').subscribe();
    const req = httpMock.expectOne(api.auth.activateAccount());
    expect(req.request.method).toBe('POST');
    expect(req.request.url).not.toContain(token);
    expect(req.request.body).toEqual({
      activationHash: token,
      email: 'a@example.com',
      password: 'secret',
    });
  });

  it('sends the token for passkey activation in the body, not the URL', () => {
    const credential = { id: 'cred' };
    service.activateWithPasskey(token, 'a@example.com', credential).subscribe();
    const req = httpMock.expectOne(api.auth.activateAccount());
    expect(req.request.method).toBe('POST');
    expect(req.request.url).not.toContain(token);
    expect(req.request.body).toEqual({
      activationHash: token,
      email: 'a@example.com',
      credential,
    });
  });
});
