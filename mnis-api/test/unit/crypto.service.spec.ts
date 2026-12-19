import { CryptoService, SEALED_PREFIX } from '../../src/common/crypto.service';

describe('CryptoService', () => {
  const crypto = new CryptoService();

  it('round-trips AES-256-GCM with a fresh IV each time', () => {
    const a = crypto.encrypt('سجل طبي');
    const b = crypto.encrypt('سجل طبي');
    expect(a).not.toEqual(b);
    expect(crypto.decrypt(a)).toBe('سجل طبي');
  });

  it('rejects tampered ciphertext', () => {
    const parts = crypto.encrypt('secret').split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => crypto.decrypt(parts.join(':'))).toThrow();
  });

  it('seals fields with a prefix and is idempotent', () => {
    const sealed = crypto.sealField('note');
    expect(sealed.startsWith(SEALED_PREFIX)).toBe(true);
    expect(crypto.sealField(sealed)).toBe(sealed);
    expect(crypto.openField(sealed)).toBe('note');
  });

  it('passes legacy plaintext and empty values through', () => {
    expect(crypto.openField('legacy text')).toBe('legacy text');
    expect(crypto.sealField(null)).toBeNull();
    expect(crypto.sealField('')).toBe('');
    expect(crypto.openField(undefined)).toBeNull();
  });

  it('blind index is deterministic and trims input', () => {
    expect(crypto.blindIndex(' 29001011234567 ')).toBe(crypto.blindIndex('29001011234567'));
    expect(crypto.blindIndex('1')).not.toBe(crypto.blindIndex('2'));
  });
});
