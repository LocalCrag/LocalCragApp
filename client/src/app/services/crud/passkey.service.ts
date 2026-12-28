import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { LoginResponse } from '../../models/login-response';
import { MessageResponse } from './auth-crud.service';
import { User } from '../../models/user';
import { ApiService } from '../core/api.service';
import { PasskeyCredentialSummary } from '../../utility/webauthn';
import { StepUpProof, stepUpBody } from './two-factor.service';

/**
 * HTTP calls for passkey registration, sign-in, and account management.
 */
@Injectable({
  providedIn: 'root',
})
export class PasskeyService {
  private http = inject(HttpClient);
  private api = inject(ApiService);

  public loginOptions(): Observable<Record<string, unknown>> {
    return this.http.post<Record<string, unknown>>(
      this.api.auth.passkeyLoginOptions(),
      {},
    );
  }

  public loginVerify(
    credential: Record<string, unknown>,
  ): Observable<LoginResponse> {
    return this.http
      .post(this.api.auth.passkeyLoginVerify(), { credential })
      .pipe(map((res) => LoginResponse.deserialize(res)));
  }

  /**
   * The second-factor code is checked here, before the browser asks for the
   * passkey. registerVerify needs the password only.
   */
  public registerOptions(
    password?: string | null,
    secondFactorCode?: string | null,
  ): Observable<Record<string, unknown>> {
    return this.http.post<Record<string, unknown>>(
      this.api.auth.passkeyRegisterOptions(),
      {
        password: password ?? null,
        secondFactorCode: secondFactorCode?.trim() || null,
      },
    );
  }

  public registerVerify(
    credential: Record<string, unknown>,
    name: string,
    proof?: {
      password?: string | null;
      stepUpCredential?: Record<string, unknown> | null;
    },
  ): Observable<PasskeyCredentialSummary> {
    return this.http.post<PasskeyCredentialSummary>(
      this.api.auth.passkeyRegisterVerify(),
      {
        credential,
        name,
        password: proof?.password ?? null,
        stepUpCredential: proof?.stepUpCredential ?? null,
      },
    );
  }

  public list(): Observable<PasskeyCredentialSummary[]> {
    return this.http.get<PasskeyCredentialSummary[]>(this.api.auth.passkeys());
  }

  /** Needs the password, or a passkey assertion when the account has no password. */
  public delete(passkeyId: string, proof: StepUpProof): Observable<void> {
    return this.http.delete<void>(this.api.auth.passkey(passkeyId), {
      body: stepUpBody(proof),
    });
  }

  public rename(
    passkeyId: string,
    name: string,
  ): Observable<PasskeyCredentialSummary> {
    return this.http.patch<PasskeyCredentialSummary>(
      this.api.auth.passkey(passkeyId),
      { name },
    );
  }

  public signupOptions(profile: {
    firstname: string;
    lastname: string;
    email: string;
  }): Observable<Record<string, unknown>> {
    return this.http.post<Record<string, unknown>>(
      this.api.auth.passkeySignupOptions(),
      profile,
    );
  }

  public signupVerify(
    credential: Record<string, unknown>,
    name: string,
  ): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(
      this.api.auth.passkeySignupVerify(),
      {
        credential,
        name,
      },
    );
  }

  /** Needs the current password, and a code when the account has a second factor. */
  public removePassword(
    password: string,
    secondFactorCode?: string | null,
  ): Observable<User> {
    return this.http
      .delete(this.api.account.removePassword(), {
        body: stepUpBody({ password, secondFactorCode }),
      })
      .pipe(map((res) => User.deserialize(res)));
  }
}
