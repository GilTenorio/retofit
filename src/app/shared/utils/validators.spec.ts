import { FormControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { matchFields, strongPassword } from './validators';

describe('validators', () => {
  it('exige contraseñas de 8+ caracteres con letras y números', () => {
    expect(strongPassword(new FormControl('abc12345'))).toBeNull();
    expect(strongPassword(new FormControl('abcdefgh'))).toEqual({ password: true });
    expect(strongPassword(new FormControl('1234567'))).toEqual({ password: true });
  });

  it('compara dos campos', () => {
    const g = new FormGroup({ a: new FormControl('x1234567'), b: new FormControl('x1234568') }, { validators: matchFields('a', 'b') });
    expect(g.errors).toEqual({ mismatch: true });
  });
});
