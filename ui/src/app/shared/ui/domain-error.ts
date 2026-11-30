import { effect, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';

/**
 * Refleja en un control el error que calcula el dominio. Los controles no tienen validators propios:
 * la regla es del dominio, y el control solo existe para que Material marque el campo como inválido
 * (`aria-invalid`, color y `mat-error` asociado por `aria-describedby`).
 *
 * Hay que llamarlo en un contexto de inyección (el constructor del componente).
 */
export function mirrorDomainError(control: AbstractControl, message: Signal<string | null>): void {
  const value = toSignal(control.valueChanges, { initialValue: control.value });
  effect(() => {
    // Cada cambio de valor revalida el control y borra los errores, aunque el mensaje siga siendo el
    // mismo: leer el valor hace que el effect corra en cada cambio y los vuelva a poner.
    value();
    const error = message();
    control.setErrors(error ? { domain: error } : null);
  });
}

/** Muestra el error apenas existe: cuándo mostrarlo ya lo decide el mensaje que se refleja. */
export const showWhenInvalid: ErrorStateMatcher = { isErrorState: (control) => !!control?.invalid };
