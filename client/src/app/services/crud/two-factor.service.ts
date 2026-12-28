import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { User } from '../../models/user';
import { ApiService } from '../core/api.service';
import { MessageResponse } from './auth-crud.service';

export interface TotpSetupResponse {
  secret: string;
  otpauthUri: string;
  qrCode: string;
}

/**
 * The password, or a passkey assertion when the account has no password.
 * With the password an account that has a second factor also sends a current code.
 */
export interface StepUpProof {
  password?: string | null;
  stepUpCredential?: Record<string, unknown> | null;
  secondFactorCode?: string | null;
}

export interface TotpStepUp extends StepUpProof {
  currentCode?: string | null;
}

export function stepUpBody(proof: StepUpProof): StepUpProof {
  return {
    password: proof.password ?? null,
    stepUpCredential: proof.stepUpCredential ?? null,
    secondFactorCode: proof.secondFactorCode?.trim() || null,
  };
}

/**
 * Turns authenticator and email two-factor authentication on and off.
 */
@Injectable({
  providedIn: 'root',
})
export class TwoFactorService {
  private http = inject(HttpClient);
  private api = inject(ApiService);

  public startTotp(proof: TotpStepUp = {}): Observable<TotpSetupResponse> {
    return this.http.post<TotpSetupResponse>(this.api.account.totp(), {
      ...stepUpBody(proof),
      currentCode: proof.currentCode ?? null,
    });
  }

  public confirmTotp(code: string, proof: TotpStepUp = {}): Observable<User> {
    return this.http
      .post(this.api.account.totpConfirm(), {
        code,
        ...stepUpBody(proof),
        currentCode: proof.currentCode ?? null,
      })
      .pipe(map((payload) => User.deserialize(payload)));
  }

  public disableTotp(proof: TotpStepUp): Observable<User> {
    return this.http
      .delete(this.api.account.totp(), {
        body: { ...stepUpBody(proof), currentCode: proof.currentCode ?? null },
      })
      .pipe(map((payload) => User.deserialize(payload)));
  }

  public startEmail(): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(
      this.api.account.emailTwoFactor(),
      {},
    );
  }

  /** Emails a code that confirms a sensitive change on an account with email codes. */
  public sendStepUpCode(): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(
      this.api.account.stepUpEmailCode(),
      {},
    );
  }

  public confirmEmail(code: string): Observable<User> {
    return this.http
      .post(this.api.account.emailTwoFactorConfirm(), { code })
      .pipe(map((payload) => User.deserialize(payload)));
  }

  public disableEmail(proof: StepUpProof): Observable<User> {
    return this.http
      .delete(this.api.account.emailTwoFactor(), { body: stepUpBody(proof) })
      .pipe(map((payload) => User.deserialize(payload)));
  }
}
