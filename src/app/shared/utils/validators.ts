import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Al menos 8 caracteres, con letras y números. */
export const strongPassword: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = String(control.value ?? '');
  if (!value) return null;
  return value.length >= 8 && /[A-Za-zÀ-ÿ]/.test(value) && /\d/.test(value) ? null : { password: true };
};

export function matchFields(a: string, b: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null =>
    group.get(a)?.value === group.get(b)?.value ? null : { mismatch: true };
}
