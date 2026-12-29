import { User } from './user';

/** `user_registration_args` and `user_args` in server/src/webargs_schemas/user_args.py. */
const REGISTRATION_ARGS = ['email', 'firstname', 'lastname', 'password'];
const ACCOUNT_REQUIRED_ARGS = ['avatar', 'email', 'firstname', 'lastname'];

const payload = {
  id: 'u1',
  timeCreated: '2025-12-01T09:00:00',
  slug: 'jane-doe',
  email: 'jane@example.com',
  firstname: 'Jane',
  lastname: 'Doe',
  activated: true,
  superadmin: false,
  admin: true,
  moderator: true,
  member: true,
  suggestionsEnabled: false,
  activatedAt: '2025-12-02T10:00:00',
  passwordChangedAt: '2026-01-05T08:00:00Z',
  lastSeenAt: '2026-06-01T12:00:00',
  ascentCount: 4,
  commentCount: 5,
  galleryUploadCount: 6,
  reactionCount: 7,
  avatar: { id: 'av', filename: 'a.png', width: 1, height: 1 },
  accountLanguage: 'de',
  accountColorScheme: 'dark',
  todoListPrivate: true,
  hasPassword: false,
  totpEnabled: true,
  emailTwoFactorEnabled: true,
};

describe('User', () => {
  it('deserializes the account payload', () => {
    const user = User.deserialize(payload);
    expect(user.fullname).toBe('Jane Doe');
    expect(user.routerLink).toBe('/users/jane-doe');
    expect(user.activatedAt).toEqual(new Date('2025-12-02T10:00:00Z'));
    expect(user.passwordChangedAt).toEqual(new Date('2026-01-05T08:00:00Z'));
    expect(user.lastSeenAt).toEqual(new Date('2026-06-01T12:00:00Z'));
    expect(user.avatar.id).toBe('av');
    expect(user).toMatchObject({
      admin: true,
      moderator: true,
      member: true,
      suggestionsEnabled: false,
      accountLanguage: 'de',
      accountColorScheme: 'dark',
      todoListPrivate: true,
      hasPassword: false,
      totpEnabled: true,
      emailTwoFactorEnabled: true,
      ascentCount: 4,
      reactionCount: 7,
    });
  });

  it('applies defaults for the slim user schema', () => {
    const user = User.deserialize({
      id: 'u1',
      slug: 'x',
      firstname: 'A',
      lastname: 'B',
    });
    expect(user.suggestionsEnabled).toBe(true);
    expect(user.hasPassword).toBe(true);
    expect(user.todoListPrivate).toBe(false);
    expect(user.totpEnabled).toBe(false);
    expect(user.emailTwoFactorEnabled).toBe(false);
    expect(user.accountColorScheme).toBe('system');
    expect(user.ascentCount).toBe(0);
    expect(user.galleryUploadCount).toBe(0);
    expect(user.avatar).toBeNull();
    expect(user.activatedAt).toBeNull();
    expect(user.passwordChangedAt).toBeNull();
  });

  it('serializes a registration', () => {
    const user = User.deserialize(payload);
    user.password = 'correct horse battery staple';
    const body = User.serializeNewUser(user);
    expect(Object.keys(body).sort()).toEqual(REGISTRATION_ARGS);
    expect(body).toEqual({
      firstname: 'Jane',
      lastname: 'Doe',
      email: 'jane@example.com',
      password: 'correct horse battery staple',
    });
  });

  it('serializes account info with the avatar id', () => {
    const body = User.serializeAccountInfo(User.deserialize(payload));
    expect(Object.keys(body).sort()).toEqual(ACCOUNT_REQUIRED_ARGS);
    expect(body.avatar).toBe('av');
    expect(
      User.serializeAccountInfo(User.deserialize({ ...payload, avatar: null }))
        .avatar,
    ).toBeNull();
  });
});
