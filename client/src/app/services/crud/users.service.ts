import { Injectable, inject } from '@angular/core';
import { ApiService } from '../core/api.service';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { User } from '../../models/user';
import { StepUpProof, stepUpBody } from './two-factor.service';
import { UserPromotionTargets } from '../../enums/user-promotion-targets';
import { deserializeGradeList, GradeDistribution } from '../../models/scale';
import {
  UserStatistics,
  UserStatisticsModel,
} from '../../models/user-statistics';
import { httpGetOptions } from '../../utility/http/query-params';

export interface UserListPageQuery {
  page: number;
  perPage: number;
  q?: string;
  role?: string;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface UserPage {
  items: User[];
  hasNext: boolean;
  total: number;
}

@Injectable({
  providedIn: 'root',
})
export class UsersService {
  private api = inject(ApiService);
  private http = inject(HttpClient);

  public registerUser(user: User): Observable<void> {
    return this.http
      .post(this.api.users.register(), User.serializeNewUser(user))
      .pipe(map(() => undefined));
  }

  public updateAccount(
    user: User,
    proof?: {
      currentPassword?: string;
      passkey?: Record<string, unknown>;
      secondFactorCode?: string;
    },
  ): Observable<User> {
    return this.http
      .put(this.api.account.update(), {
        ...User.serializeAccountInfo(user),
        ...(proof?.currentPassword
          ? { currentPassword: proof.currentPassword }
          : {}),
        ...(proof?.passkey ? { passkey: proof.passkey } : {}),
        ...(proof?.secondFactorCode
          ? { secondFactorCode: proof.secondFactorCode }
          : {}),
      })
      .pipe(map(User.deserialize));
  }

  public resendUserCreateMail(user: User): Observable<null> {
    return this.http
      .put(this.api.users.resendUserCreateMail(user.id), null)
      .pipe(map(() => null));
  }

  public changeEmail(hash: string): Observable<void> {
    return this.http
      .put(this.api.account.changeEmail(), { newEmailHash: hash })
      .pipe(map(() => undefined));
  }

  public cancelEmailChange(hash: string): Observable<void> {
    return this.http
      .put(this.api.account.cancelEmailChange(), { newEmailHash: hash })
      .pipe(map(() => undefined));
  }

  public getModerators(): Observable<User[]> {
    return this.http
      .get(this.api.users.getModerators())
      .pipe(map((userListJson: any) => userListJson.map(User.deserialize)));
  }

  public getUserPage(query: UserListPageQuery): Observable<UserPage> {
    return this.http
      .get(
        this.api.users.getList(),
        httpGetOptions({
          page: query.page,
          perPage: query.perPage,
          q: query.q || undefined,
          role: query.role && query.role !== 'all' ? query.role : undefined,
          sort: query.sort,
          order: query.order,
        }),
      )
      .pipe(
        map((payload: any) => ({
          items: payload.items.map(User.deserialize),
          hasNext: payload.hasNext,
          total: payload.total,
        })),
      );
  }

  public getUser(slug: string): Observable<User> {
    return this.http
      .get(this.api.users.getDetail(slug))
      .pipe(map(User.deserialize));
  }

  public clearAuthenticator(user: User): Observable<User> {
    return this.http
      .delete(this.api.users.clearAuthenticator(user.id))
      .pipe(map(User.deserialize));
  }

  public deleteUser(user: User): Observable<null> {
    return this.http
      .delete(this.api.users.delete(user.id))
      .pipe(map(() => null));
  }

  public deleteOwnUser(proof: StepUpProof): Observable<null> {
    return this.http
      .delete(this.api.account.deleteOwnUser(), { body: stepUpBody(proof) })
      .pipe(map(() => null));
  }

  public promoteUser(
    id: string,
    target: UserPromotionTargets,
  ): Observable<User> {
    return this.http
      .put(this.api.users.promoteUser(id), { promotionTarget: target })
      .pipe(map(User.deserialize));
  }

  public setSuggestionsEnabled(id: string, enabled: boolean): Observable<User> {
    return this.http
      .put(this.api.users.setSuggestionsEnabled(id), {
        suggestionsEnabled: enabled,
      })
      .pipe(map(User.deserialize));
  }

  public getUserGrades(userSlug: string): Observable<{
    distribution: GradeDistribution;
    flashDistribution: GradeDistribution;
  }> {
    return this.http.get(this.api.users.getGrades(userSlug)).pipe(
      map((payload: any) => ({
        distribution: deserializeGradeList(payload.distribution ?? {}),
        flashDistribution: deserializeGradeList(
          payload.flashDistribution ?? {},
        ),
      })),
    );
  }

  public getUserStatistics(userSlug: string): Observable<UserStatistics> {
    return this.http
      .get(this.api.users.getStatistics(userSlug))
      .pipe(map(UserStatisticsModel.deserialize));
  }
}
