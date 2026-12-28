import {
  captureOneTimeTokenFromLocation,
  parseOneTimeTokenUrl,
  scrubOneTimeTokens,
  scrubOneTimeTokensDeep,
  takeOneTimeToken,
} from './one-time-token-url';

const TOKEN = '3f0c1f0e-8a52-4a3e-9d55-0c5b7f1f6a11';

describe('parseOneTimeTokenUrl', () => {
  it('reads the token from the fragment', () => {
    expect(parseOneTimeTokenUrl('/reset-password', `#${TOKEN}`)).toEqual({
      route: 'reset-password',
      token: TOKEN,
      cleanPath: '/reset-password',
    });
    expect(parseOneTimeTokenUrl('/activate-account', `#${TOKEN}`)).toEqual({
      route: 'activate-account',
      token: TOKEN,
      cleanPath: '/activate-account',
    });
    expect(parseOneTimeTokenUrl('/change-email', `#${TOKEN}`)).toEqual({
      route: 'change-email',
      token: TOKEN,
      cleanPath: '/change-email',
    });
  });

  it('reads the token from a path segment', () => {
    expect(parseOneTimeTokenUrl(`/change-email/${TOKEN}`, '')).toEqual({
      route: 'change-email',
      token: TOKEN,
      cleanPath: '/change-email',
    });
    expect(parseOneTimeTokenUrl(`/reset-password/${TOKEN}`, '')?.token).toBe(
      TOKEN,
    );
  });

  it('tells the cancel link from the confirm link', () => {
    expect(parseOneTimeTokenUrl(`/change-email/cancel/${TOKEN}`, '')).toEqual({
      route: 'change-email/cancel',
      token: TOKEN,
      cleanPath: '/change-email/cancel',
    });
    expect(parseOneTimeTokenUrl('/change-email/cancel', '')).toBeNull();
    expect(parseOneTimeTokenUrl('/change-email/cancel', `#${TOKEN}`)).toEqual({
      route: 'change-email/cancel',
      token: TOKEN,
      cleanPath: '/change-email/cancel',
    });
  });

  it('ignores token routes without a token and all other routes', () => {
    expect(parseOneTimeTokenUrl('/reset-password', '')).toBeNull();
    expect(parseOneTimeTokenUrl('/activate-account/', '#')).toBeNull();
    expect(parseOneTimeTokenUrl('/login', `#${TOKEN}`)).toBeNull();
    expect(
      parseOneTimeTokenUrl(`/topo/reset-password/${TOKEN}`, ''),
    ).toBeNull();
    expect(
      parseOneTimeTokenUrl(`/reset-password/${TOKEN}/more`, ''),
    ).toBeNull();
  });
});

describe('captureOneTimeTokenFromLocation', () => {
  function fakeHistory() {
    const calls: unknown[][] = [];
    return {
      calls,
      state: { navigationId: 1 },
      replaceState: (...args: unknown[]) => calls.push(args),
    };
  }

  it('replaces the address with the bare route and keeps the token in memory', () => {
    const history = fakeHistory();
    captureOneTimeTokenFromLocation(
      { pathname: `/change-email/${TOKEN}`, hash: '', search: '?lang=de' },
      history,
    );
    expect(history.calls).toEqual([
      [{ navigationId: 1 }, '', '/change-email?lang=de'],
    ]);
    expect(takeOneTimeToken('change-email')).toBe(TOKEN);
  });

  it('removes a fragment token from the address', () => {
    const history = fakeHistory();
    captureOneTimeTokenFromLocation(
      { pathname: '/activate-account', hash: `#${TOKEN}`, search: '' },
      history,
    );
    expect(history.calls).toEqual([
      [{ navigationId: 1 }, '', '/activate-account'],
    ]);
    expect(takeOneTimeToken('activate-account')).toBe(TOKEN);
  });

  it('removes the fragment token of both email-change links', () => {
    const confirm = fakeHistory();
    captureOneTimeTokenFromLocation(
      { pathname: '/change-email', hash: `#${TOKEN}`, search: '' },
      confirm,
    );
    expect(confirm.calls).toEqual([[{ navigationId: 1 }, '', '/change-email']]);
    expect(takeOneTimeToken('change-email/cancel')).toBe('');
    expect(takeOneTimeToken('change-email')).toBe(TOKEN);

    const cancel = fakeHistory();
    captureOneTimeTokenFromLocation(
      { pathname: '/change-email/cancel', hash: `#${TOKEN}`, search: '' },
      cancel,
    );
    expect(cancel.calls).toEqual([
      [{ navigationId: 1 }, '', '/change-email/cancel'],
    ]);
    expect(takeOneTimeToken('change-email')).toBe('');
    expect(takeOneTimeToken('change-email/cancel')).toBe(TOKEN);
  });

  it('hands a token out once and only for its own route', () => {
    captureOneTimeTokenFromLocation(
      { pathname: `/change-email/cancel/${TOKEN}`, hash: '', search: '' },
      fakeHistory(),
    );
    expect(takeOneTimeToken('change-email')).toBe('');
    expect(takeOneTimeToken('change-email/cancel')).toBe(TOKEN);
    expect(takeOneTimeToken('change-email/cancel')).toBe('');
  });

  it('leaves other addresses alone', () => {
    const history = fakeHistory();
    captureOneTimeTokenFromLocation(
      { pathname: '/topo/some-crag', hash: '#section', search: '' },
      history,
    );
    captureOneTimeTokenFromLocation(
      { pathname: '/reset-password', hash: '', search: '' },
      history,
    );
    expect(history.calls).toEqual([]);
    expect(takeOneTimeToken('reset-password')).toBe('');
  });
});

describe('scrubOneTimeTokens', () => {
  it('filters tokens in paths and fragments', () => {
    const origin = 'https://crag.example';
    expect(scrubOneTimeTokens(`${origin}/reset-password#${TOKEN}`)).toBe(
      `${origin}/reset-password#[Filtered]`,
    );
    expect(scrubOneTimeTokens(`${origin}/reset-password/${TOKEN}`)).toBe(
      `${origin}/reset-password/[Filtered]`,
    );
    expect(scrubOneTimeTokens(`${origin}/activate-account/${TOKEN}?a=1`)).toBe(
      `${origin}/activate-account/[Filtered]?a=1`,
    );
    expect(scrubOneTimeTokens(`/change-email/${TOKEN}`)).toBe(
      '/change-email/[Filtered]',
    );
    expect(scrubOneTimeTokens(`/change-email/cancel/${TOKEN}`)).toBe(
      '/change-email/cancel/[Filtered]',
    );
    expect(scrubOneTimeTokens(`/change-email#${TOKEN}`)).toBe(
      '/change-email#[Filtered]',
    );
    expect(scrubOneTimeTokens(`/change-email/cancel#${TOKEN}`)).toBe(
      '/change-email/cancel#[Filtered]',
    );
    expect(scrubOneTimeTokens(`/activate-account%23${TOKEN}`)).toBe(
      '/activate-account%23[Filtered]',
    );
    expect(
      scrubOneTimeTokens(`from /reset-password#${TOKEN} to /reset-password`),
    ).toBe('from /reset-password#[Filtered] to /reset-password');
  });

  it('keeps addresses without a token', () => {
    for (const url of [
      'https://crag.example/reset-password',
      'https://crag.example/change-email/cancel',
      'https://crag.example/change-email/cancel?x=1',
      'https://crag.example/api/activate-account/details',
      'https://crag.example/api/activate-account',
      'https://crag.example/topo/some-crag#lines',
      '/reset-password.component-ABC123.js',
      'https://crag.example/topo/no-reset-password/line',
    ]) {
      expect(scrubOneTimeTokens(url)).toBe(url);
    }
  });
});

describe('scrubOneTimeTokensDeep', () => {
  it('scrubs a Sentry error event', () => {
    const event = {
      request: { url: `https://crag.example/reset-password/${TOKEN}` },
      breadcrumbs: [
        {
          category: 'navigation',
          data: {
            from: `/reset-password#${TOKEN}`,
            to: '/reset-password',
          },
        },
      ],
      exception: {
        values: [{ value: `Cannot match any routes: change-email/${TOKEN}` }],
      },
      timestamp: 1,
    };
    const scrubbed = scrubOneTimeTokensDeep(event);
    expect(scrubbed).toBe(event);
    expect(JSON.stringify(scrubbed)).not.toContain(TOKEN);
    expect(event.request.url).toBe(
      'https://crag.example/reset-password/[Filtered]',
    );
    expect(event.breadcrumbs[0].data.to).toBe('/reset-password');
    expect(event.timestamp).toBe(1);
  });

  it('scrubs transaction names, span descriptions and span data', () => {
    const event = {
      type: 'transaction',
      transaction: `/activate-account/${TOKEN}`,
      contexts: {
        trace: { data: { 'url.full': `https://crag.example/x#y` } },
      },
      spans: [
        {
          op: 'browser.request',
          description: `https://crag.example/change-email/cancel/${TOKEN}`,
          data: { 'http.url': `https://crag.example/change-email/${TOKEN}` },
        },
      ],
    };
    scrubOneTimeTokensDeep(event);
    expect(JSON.stringify(event)).not.toContain(TOKEN);
    expect(event.transaction).toBe('/activate-account/[Filtered]');
    expect(event.contexts.trace.data['url.full']).toBe(
      'https://crag.example/x#y',
    );
  });

  it('scrubs a replay navigation entry', () => {
    const event = {
      type: 5,
      timestamp: 1,
      data: {
        tag: 'performanceSpan',
        payload: {
          op: 'navigation.navigate',
          description: `https://crag.example/change-email/${TOKEN}`,
        },
      },
    };
    scrubOneTimeTokensDeep(event);
    expect(event.data.payload.description).toBe(
      'https://crag.example/change-email/[Filtered]',
    );
  });

  it('survives cycles and leaves non-plain objects untouched', () => {
    const date = new Date(0);
    const event: Record<string, unknown> = {
      url: `/reset-password/${TOKEN}`,
      date,
      nothing: null,
    };
    event['self'] = event;
    scrubOneTimeTokensDeep(event);
    expect(event['url']).toBe('/reset-password/[Filtered]');
    expect(event['date']).toBe(date);
    expect(event['self']).toBe(event);
  });
});
