import { describe, expect, it } from 'vitest';
import { mapProfile, toProfileRow } from './profile.mapper';

describe('profile.mapper', () => {
  it('convierte una fila de Supabase al modelo del dominio', () => {
    const p = mapProfile({
      id: 'u1',
      display_name: 'Gil',
      avatar_url: null,
      locale: 'en',
      weight_unit: 'lb',
      height_cm: '172.5',
      theme: 'dark',
      is_superadmin: false,
    });
    expect(p).toEqual({
      id: 'u1',
      displayName: 'Gil',
      avatarUrl: null,
      locale: 'en',
      weightUnit: 'lb',
      heightCm: 172.5,
      isSuperadmin: false,
      theme: 'dark',
    });
  });

  it('usa valores seguros ante datos desconocidos', () => {
    const p = mapProfile({
      id: 'u1', display_name: 'X', avatar_url: null, locale: 'fr', weight_unit: 'st',
      height_cm: null, theme: 'neon', is_superadmin: false,
    });
    expect(p.locale).toBe('es-MX');
    expect(p.weightUnit).toBe('kg');
    expect(p.theme).toBe('system');
  });

  it('solo envía las columnas que cambiaron', () => {
    expect(toProfileRow({ displayName: '  Ana  ', theme: 'light' })).toEqual({ display_name: 'Ana', theme: 'light' });
  });
});
