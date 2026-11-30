import { Pipe, PipeTransform } from '@angular/core';

import { formatMoney, Money } from '../../domain/money';

/** `{{ monto | money }}` → "$ 1.234,56". El formato es del dominio; el pipe solo lo expone al template. */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: Money): string {
    return formatMoney(value);
  }
}
