import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { HttpClient, HttpContext } from '@angular/common/http';
import { ApiService } from '../core/api.service';
import { LoginResponse } from '../../models/login-response';
import {
  deserializePasswordAuth,
  PasswordAuthResult,
} from '../../models/two-factor-challenge';
import { map } from 'rxjs/operators';
import { SKIP_UNAUTHORIZED_HANDLING } from '../../utility/http-context/skip-unauthorized-handling.context';

/**
 * A simple response that only contains a message.
 */
export interface MessageResponse {
  message: string;
}

/**
 * A CRUD service that performs authorization requests.
 */
@Injectable({
  providedIn: 'root',
})
export class AuthCrudService {
  private http = inject(HttpClient);
  private api = inject(ApiService);

  /**
   * Performs a login HTTP request.
   *
   * @param email Email to log in with.
   * @param password Password to log in with.
   * @return Returns an Observable that resolves to a login response.
   */
  public login(
    email: string,
    password: string,
  ): Observable<PasswordAuthResult> {
    return this.http
      .post(this.api.auth.login(), { email, password })
      .pipe(map((res) => deserializePasswordAuth(res)));
  }

  /**
   * Completes a password login with an authenticator or email code.
   */
  public verifyTwoFactor(
    challengeToken: string,
    code: string,
  ): Observable<LoginResponse> {
    return this.http
      .post(this.api.auth.loginTwoFactor(), { challengeToken, code })
      .pipe(map((res) => LoginResponse.deserialize(res)));
  }

  /**
   * Asks the server to email a login code for the current challenge.
   */
  public sendTwoFactorEmail(
    challengeToken: string,
  ): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(
      this.api.auth.loginTwoFactorEmail(),
      {
        challengeToken,
      },
    );
  }

  /**
   * Whether this unused activation link belongs to a password account.
   * Does not return the address and does not activate the account.
   */
  public activationDetails(activationHash: string): Observable<{
    hasPassword: boolean;
  }> {
    return this.http.post<{ hasPassword: boolean }>(
      this.api.auth.activationDetails(),
      { activationHash },
    );
  }

  /**
   * Asks for a new activation mail. The response is the same when no mail is sent.
   */
  public resendActivation(email: string): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(this.api.auth.resendActivation(), {
      email,
    });
  }

  /**
   * Activates the account and signs in when the password matches.
   */
  public activateAccount(
    activationHash: string,
    email: string,
    password: string,
  ): Observable<PasswordAuthResult> {
    return this.http
      .post(this.api.auth.activateAccount(), {
        activationHash,
        email,
        password,
      })
      .pipe(map((res) => deserializePasswordAuth(res)));
  }

  /**
   * Activates a passkey account when the assertion matches the passkey from signup.
   */
  public activateWithPasskey(
    activationHash: string,
    email: string,
    credential: Record<string, unknown>,
  ): Observable<PasswordAuthResult> {
    return this.http
      .post(this.api.auth.activateAccount(), {
        activationHash,
        email,
        credential,
      })
      .pipe(map((res) => deserializePasswordAuth(res)));
  }

  /**
   * Ends the current session.
   *
   * @return Observable that resolves to a message response.
   */
  public logout(): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(this.api.auth.logout(), null);
  }

  /**
   * Returns the current session user, or errors with 401 if unauthenticated.
   *
   * @return Observable that resolves to a login-style response with user.
   */
  public getMe(): Observable<LoginResponse> {
    return this.http
      .get(this.api.auth.me(), {
        context: new HttpContext().set(SKIP_UNAUTHORIZED_HANDLING, true),
      })
      .pipe(map((res) => LoginResponse.deserialize(res)));
  }

  /**
   * Requests a reset password mail.
   *
   * @param email Email to identify the user with
   * @return Returns an Observable that resolves to a message response.
   */
  public forgotPassword(email: string): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(this.api.auth.forgotPassword(), {
      email,
    });
  }

  /**
   * Requests a reset password mail.
   *
   * @param newPassword New password for the user.
   * @param resetPasswordHash Hash to validate that the user actually requested to reset the password.
   * @return Returns an Observable that resolves to a login response.
   */
  public resetPassword(
    newPassword: string,
    resetPasswordHash: string,
  ): Observable<PasswordAuthResult> {
    return this.http
      .post(this.api.auth.resetPassword(), { newPassword, resetPasswordHash })
      .pipe(map((res) => deserializePasswordAuth(res)));
  }

  /**
   * Changes a user's password.
   *
   * @param oldPassword The old password.
   * @param newPassword The new password.
   * @param stepUpCredential A passkey assertion, required when the account has no password yet.
   * @param secondFactorCode A current code, required with the old password when the account has a second factor.
   */
  public changePassword(
    oldPassword: string | null,
    newPassword: string,
    stepUpCredential: Record<string, unknown> | null = null,
    secondFactorCode: string | null = null,
  ): Observable<MessageResponse> {
    return this.http.put<MessageResponse>(this.api.auth.changePassword(), {
      oldPassword,
      newPassword,
      stepUpCredential,
      secondFactorCode: secondFactorCode?.trim() || null,
    });
  }
}
