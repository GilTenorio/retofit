import { describe, expect, it } from 'vitest';
import { safeReturnUrl } from './safe-return-url';

describe('safeReturnUrl', () => {
  it('acepta rutas internas', () => {
    expect(safeReturnUrl('/join/ABCD2345')).toBe('/join/ABCD2345');
  });
  it('rechaza URLs externas o vacías', () => {
    for (const bad of ['https://malo.com', '//malo.com', '/\\malo.com', '', null, undefined, 'tabs']) {
      expect(safeReturnUrl(bad)).toBe('/tabs/home');
    }
  });
});
