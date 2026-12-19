import {
  createGuestChannelCookie,
  hasGuestChannelAccess,
} from '../../../src/utils/guestChannelAccess';

describe('guest channel access', () => {
  const creator = 'creator-1';
  const hash = '$2b$test-hash';
  let previousSecret: string | undefined;

  beforeEach(() => {
    previousSecret = process.env.JWT_ACCESS_SECRET;
    process.env.JWT_ACCESS_SECRET = 'guest-channel-test-secret';
  });
  afterEach(() => {
    process.env.JWT_ACCESS_SECRET = previousSecret;
  });

  it('only grants access to the channel and code used to create the cookie', () => {
    const cookie = createGuestChannelCookie(creator, hash, null);
    expect(hasGuestChannelAccess(cookie, creator, hash)).toBe(true);
    expect(hasGuestChannelAccess(cookie, 'other-creator', hash)).toBe(false);
    expect(hasGuestChannelAccess(cookie, creator, 'changed-code')).toBe(false);
    expect(hasGuestChannelAccess(undefined, creator, hash)).toBe(false);
  });

  it('allows the production website to send the cookie to the API', () => {
    const previousEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(createGuestChannelCookie(creator, hash, null)).toContain(
        'SameSite=None; Secure',
      );
    } finally {
      process.env.NODE_ENV = previousEnv;
    }
  });

  it('expires timed access and rejects tampered cookies', () => {
    jest.useFakeTimers();
    try {
      const cookie = createGuestChannelCookie(creator, hash, '1_month');
      expect(hasGuestChannelAccess(cookie, creator, hash)).toBe(true);
      expect(
        hasGuestChannelAccess(
          cookie.replace(/=([^;]+)/, '=invalid'),
          creator,
          hash,
        ),
      ).toBe(false);
      jest.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
      expect(hasGuestChannelAccess(cookie, creator, hash)).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
