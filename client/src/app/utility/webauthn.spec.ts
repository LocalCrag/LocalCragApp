import { vi } from 'vitest';
import {
  createPasskey,
  getPasskey,
  isConditionalMediationAvailable,
  isPasskeyCancellation,
  isPasskeySupported,
} from './webauthn';

/** base64url without padding, as py_webauthn sends it. */
function b64url(bytes: number[]): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function buffer(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

function bytesOf(value: BufferSource): number[] {
  return Array.from(
    value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
  );
}

/** Bytes whose base64 needs "+", "/" and padding. */
const challengeBytes = [0xfb, 0xff, 0xbf, 0x01];
const userIdBytes = [0xfa, 0xfe];
const credentialIdBytes = [1, 2, 3, 250, 251];

describe('webauthn', () => {
  let credentials: {
    create: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
  };
  const originalCredential = (window as any).PublicKeyCredential;

  beforeEach(() => {
    credentials = { create: vi.fn(), get: vi.fn() };
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: credentials,
    });
    (window as any).PublicKeyCredential = function PublicKeyCredential() {};
  });

  afterEach(() => {
    delete (navigator as any).credentials;
    (window as any).PublicKeyCredential = originalCredential;
  });

  describe('isPasskeySupported', () => {
    it('is true when the browser has WebAuthn', () => {
      expect(isPasskeySupported()).toBe(true);
    });

    it('is false without PublicKeyCredential', () => {
      delete (window as any).PublicKeyCredential;

      expect(isPasskeySupported()).toBe(false);
    });

    it('is false without navigator.credentials.create', () => {
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: { get: vi.fn() },
      });

      expect(isPasskeySupported()).toBe(false);
    });
  });

  describe('isConditionalMediationAvailable', () => {
    it('asks the browser when it can tell', async () => {
      (window as any).PublicKeyCredential.isConditionalMediationAvailable =
        vi.fn(async () => true);

      expect(await isConditionalMediationAvailable()).toBe(true);
    });

    it('is false when the browser cannot tell', async () => {
      expect(await isConditionalMediationAvailable()).toBe(false);
    });

    it('is false without WebAuthn', async () => {
      delete (window as any).PublicKeyCredential;

      expect(await isConditionalMediationAvailable()).toBe(false);
    });
  });

  describe('isPasskeyCancellation', () => {
    it.each(['NotAllowedError', 'AbortError'])('is true for %s', (name) => {
      expect(isPasskeyCancellation(new DOMException('x', name))).toBe(true);
    });

    it('is false for other errors', () => {
      expect(
        isPasskeyCancellation(new DOMException('x', 'InvalidStateError')),
      ).toBe(false);
      const error = new Error('x');
      error.name = 'NotAllowedError';
      expect(isPasskeyCancellation(error)).toBe(false);
      expect(isPasskeyCancellation('NotAllowedError')).toBe(false);
    });
  });

  describe('createPasskey', () => {
    const options = {
      rp: { id: 'example.com', name: 'LocalCrag' },
      challenge: b64url(challengeBytes),
      user: { id: b64url(userIdBytes), name: 'a@b.c', displayName: 'A' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [
        { type: 'public-key', id: b64url(credentialIdBytes) },
      ],
      timeout: 60000,
    };

    function registration(fields: Record<string, unknown> = {}) {
      return {
        id: 'credential-id',
        rawId: buffer(credentialIdBytes),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: buffer([123, 125]),
          attestationObject: buffer([0xff, 0xfe, 0xfd]),
          getTransports: () => ['internal', 'hybrid'],
        },
        ...fields,
      };
    }

    it('decodes the server options into binary fields', async () => {
      credentials.create.mockResolvedValue(registration());

      await createPasskey(options);

      const publicKey = credentials.create.mock.calls[0][0].publicKey;
      expect(bytesOf(publicKey.challenge)).toEqual(challengeBytes);
      expect(bytesOf(publicKey.user.id)).toEqual(userIdBytes);
      expect(publicKey.user.name).toBe('a@b.c');
      expect(bytesOf(publicKey.excludeCredentials[0].id)).toEqual(
        credentialIdBytes,
      );
      expect(publicKey.excludeCredentials[0].type).toBe('public-key');
      expect(publicKey.rp).toEqual(options.rp);
      expect(publicKey.timeout).toBe(60000);
    });

    it('serializes the new credential as base64url JSON', async () => {
      credentials.create.mockResolvedValue(registration());

      expect(await createPasskey(options)).toEqual({
        id: 'credential-id',
        rawId: b64url(credentialIdBytes),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: b64url([123, 125]),
          attestationObject: b64url([0xff, 0xfe, 0xfd]),
          transports: ['internal', 'hybrid'],
        },
      });
    });

    it('produces URL-safe output without padding', async () => {
      credentials.create.mockResolvedValue(registration());

      const result = await createPasskey(options);
      const encoded = JSON.stringify(result);

      expect(encoded).not.toMatch(/[+/=]/);
    });

    it('handles browsers without transports or attachment', async () => {
      credentials.create.mockResolvedValue(
        registration({
          authenticatorAttachment: null,
          response: {
            clientDataJSON: buffer([1]),
            attestationObject: buffer([2]),
          },
        }),
      );

      const result = await createPasskey({
        ...options,
        excludeCredentials: undefined,
      });

      expect(result).not.toHaveProperty('authenticatorAttachment');
      expect((result['response'] as any).transports).toEqual([]);
      expect(
        credentials.create.mock.calls[0][0].publicKey.excludeCredentials,
      ).toBeUndefined();
    });

    it('treats a missing credential as a cancellation', async () => {
      credentials.create.mockResolvedValue(null);

      const error = await createPasskey(options).catch((e) => e);

      expect(isPasskeyCancellation(error)).toBe(true);
    });
  });

  describe('getPasskey', () => {
    const options = {
      challenge: b64url(challengeBytes),
      rpId: 'example.com',
      allowCredentials: [{ type: 'public-key', id: b64url(credentialIdBytes) }],
      userVerification: 'preferred',
    };

    function assertion(userHandle: ArrayBuffer | null) {
      return {
        id: 'credential-id',
        rawId: buffer(credentialIdBytes),
        type: 'public-key',
        authenticatorAttachment: 'cross-platform',
        response: {
          clientDataJSON: buffer([123, 125]),
          authenticatorData: buffer([9, 8, 7]),
          signature: buffer([0xfb, 0xff]),
          userHandle,
        },
      };
    }

    it('decodes the options and passes mediation and signal', async () => {
      credentials.get.mockResolvedValue(assertion(null));
      const signal = new AbortController().signal;

      await getPasskey(options, 'conditional', signal);

      const request = credentials.get.mock.calls[0][0];
      expect(bytesOf(request.publicKey.challenge)).toEqual(challengeBytes);
      expect(bytesOf(request.publicKey.allowCredentials[0].id)).toEqual(
        credentialIdBytes,
      );
      expect(request.publicKey.rpId).toBe('example.com');
      expect(request.mediation).toBe('conditional');
      expect(request.signal).toBe(signal);
    });

    it('serializes the assertion as base64url JSON', async () => {
      credentials.get.mockResolvedValue(assertion(buffer(userIdBytes)));

      expect(await getPasskey(options)).toEqual({
        id: 'credential-id',
        rawId: b64url(credentialIdBytes),
        type: 'public-key',
        authenticatorAttachment: 'cross-platform',
        response: {
          clientDataJSON: b64url([123, 125]),
          authenticatorData: b64url([9, 8, 7]),
          signature: b64url([0xfb, 0xff]),
          userHandle: b64url(userIdBytes),
        },
      });
    });

    it('sends a null user handle when the authenticator has none', async () => {
      credentials.get.mockResolvedValue(assertion(null));

      const result = await getPasskey({ ...options, allowCredentials: [] });

      expect((result['response'] as any).userHandle).toBeNull();
    });

    it('treats a missing credential as a cancellation', async () => {
      credentials.get.mockResolvedValue(null);

      const error = await getPasskey(options).catch((e) => e);

      expect(isPasskeyCancellation(error)).toBe(true);
    });
  });
});
