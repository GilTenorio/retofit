import { describe, expect, it } from 'vitest';
import { mapAppSettings } from './admin.repository';
import { errorToMessageKey } from '../../core/errors/error-message';

describe('mapAppSettings', () => {
  it('sin fila usa valores seguros', () => {
    expect(mapAppSettings(null)).toEqual({ announcementEs: '', announcementEn: '', announcementLevel: 'info', allowChallengeCreation: true });
  });
  it('lee la fila', () => {
    expect(mapAppSettings({ announcement_es: 'Hola', announcement_en: 'Hi', announcement_level: 'warning', allow_challenge_creation: false }))
      .toEqual({ announcementEs: 'Hola', announcementEn: 'Hi', announcementLevel: 'warning', allowChallengeCreation: false });
  });
});

describe('errores del superadmin', () => {
  it('traduce los mensajes de la base', () => {
    expect(errorToMessageKey({ message: 'La creación de retos está pausada por el momento' })).toBe('errors.challenge.creationPaused');
    expect(errorToMessageKey({ message: 'Debe quedar al menos un superadministrador' })).toBe('errors.admin.lastSuperadmin');
    expect(errorToMessageKey({ message: 'Solo un superadministrador puede hacer esto', code: '42501' })).toBe('errors.forbidden');
  });
});
