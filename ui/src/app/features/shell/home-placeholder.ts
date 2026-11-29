import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Lugar provisorio de la home: en el Paso 4 lo reemplaza la pantalla de cuentas. */
@Component({
  selector: 'app-home-placeholder',
  template: `<h1>Tus cuentas</h1>
    <p>Próximamente.</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePlaceholder {}
