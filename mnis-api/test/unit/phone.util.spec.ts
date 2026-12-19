import { maskPhone, normalizePhoneE164 } from '../../src/common/phone.util';

describe('normalizePhoneE164', () => {
  it.each([
    ['01012345678', '+201012345678'],
    ['00201012345678', '+201012345678'],
    ['+20 101 234 5678', '+201012345678'],
    ['201512345678', '+201512345678'],
    ['٠١٠١٢٣٤٥٦٧٨', '+201012345678'],
    ['+447911123456', '+447911123456'],
  ])('%s -> %s', (raw, expected) => {
    expect(normalizePhoneE164(raw)).toBe(expected);
  });

  it('returns null for empty input', () => {
    expect(normalizePhoneE164(null)).toBeNull();
    expect(normalizePhoneE164('  ')).toBeNull();
  });

  it.each(['01312345678', '+2010123', 'abc'])('rejects %s', (raw) => {
    expect(() => normalizePhoneE164(raw)).toThrow('INVALID_PHONE_NUMBER');
  });

  it('masks the middle digits', () => {
    expect(maskPhone('+201012345678')).toBe('+2010••••••78');
    expect(maskPhone(null)).toBeNull();
  });
});
