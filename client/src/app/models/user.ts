import { AbstractModel } from './abstract-model';
import { File } from './file';
import { LanguageCode } from '../utility/types/language';
import { ColorScheme } from '../services/core/theme.service';
import { deserializeSlugAttributes, HasSlug } from './mixins/has-slug';
import { parseServerUtcDate } from '../utility/parse-server-utc-date';

/**
 * Model of a user.
 */
export class User extends HasSlug(AbstractModel) {
  email: string;
  newEmail: string;
  firstname: string;
  lastname: string;
  password: string;
  activated: boolean;
  superadmin: boolean;
  admin: boolean;
  moderator: boolean;
  member: boolean;
  suggestionsEnabled: boolean;
  activatedAt: Date;
  /** Set after a password change or reset. Empty until then, including for older accounts. */
  passwordChangedAt: Date | null;
  lastSeenAt: Date | null;
  ascentCount: number;
  commentCount: number;
  galleryUploadCount: number;
  reactionCount: number;
  avatar: File;
  accountLanguage: LanguageCode;
  accountColorScheme: ColorScheme;
  todoListPrivate: boolean;
  hasPassword: boolean;
  totpEnabled: boolean;
  emailTwoFactorEnabled: boolean;

  fullname: string;
  routerLink: string;

  /**
   * Parses a user from a JSON representation.
   *
   * @param payload JSON representation of the user.
   * @return Parsed user.
   */
  public static deserialize(payload: any): User {
    const user = new User();
    AbstractModel.deserializeAbstractAttributes(user, payload);
    deserializeSlugAttributes(user, payload);
    user.id = payload.id;
    user.email = payload.email;
    user.newEmail = payload.newEmail;
    user.firstname = payload.firstname;
    user.lastname = payload.lastname;
    user.activated = payload.activated;
    user.superadmin = payload.superadmin;
    user.admin = payload.admin;
    user.moderator = payload.moderator;
    user.member = payload.member;
    user.suggestionsEnabled = payload.suggestionsEnabled !== false;
    user.activatedAt = parseServerUtcDate(payload.activatedAt);
    user.passwordChangedAt = parseServerUtcDate(payload.passwordChangedAt);
    user.lastSeenAt = parseServerUtcDate(payload.lastSeenAt);
    user.ascentCount = payload.ascentCount ?? 0;
    user.commentCount = payload.commentCount ?? 0;
    user.galleryUploadCount = payload.galleryUploadCount ?? 0;
    user.reactionCount = payload.reactionCount ?? 0;
    user.fullname = `${user.firstname} ${user.lastname}`;
    user.avatar = payload.avatar ? File.deserialize(payload.avatar) : null;
    user.routerLink = `/users/${user.slug}`;
    user.accountLanguage = payload.accountLanguage;
    user.accountColorScheme = payload.accountColorScheme ?? 'system';
    user.todoListPrivate = payload.todoListPrivate === true;
    user.hasPassword = payload.hasPassword !== false;
    user.totpEnabled = payload.totpEnabled === true;
    user.emailTwoFactorEnabled = payload.emailTwoFactorEnabled === true;
    return user;
  }

  /**
   * Marshals a new User.
   *
   * @param user User to marshall.
   * @return Marshalled User.
   */
  public static serializeNewUser(user: User): any {
    return {
      firstname: user.firstname,
      lastname: user.lastname,
      email: user.email,
      password: user.password,
    };
  }

  /**
   * Marshals contact information of a User.
   *
   * @param user User to marshall.
   * @return Marshalled User contact info.
   */
  public static serializeAccountInfo(user: User): any {
    return {
      firstname: user.firstname,
      lastname: user.lastname,
      email: user.email,
      avatar: user.avatar ? user.avatar.id : null,
    };
  }
}
