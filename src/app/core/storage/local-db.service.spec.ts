import { describe, expect, it } from 'vitest';
import { isNetworkError } from './local-db.service';

describe('isNetworkError', () => {
  it('reconoce errores de red', () => {
    expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkError({ message: 'TypeError: Load failed' })).toBe(true);
  });
  it('no confunde permisos o validaciones con falta de red', () => {
    expect(isNetworkError({ message: 'No autorizado', code: '42501' })).toBe(false);
    expect(isNetworkError({ message: 'Peso fuera de rango' })).toBe(false);
  });
});
