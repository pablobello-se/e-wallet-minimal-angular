import { Injectable } from '@angular/core';

import { AccountDirectory } from '../../application/ports/account-directory';
import { Currency } from '../../domain/money';

/**
 * La API no permite conocer la moneda de una cuenta ajena: siempre responde "desconocida" y la política
 * de moneda usa la que declara el usuario. Si el backend agrega una búsqueda de destinatario, se reemplaza
 * este adapter y nada más.
 */
@Injectable()
export class UnavailableAccountDirectory extends AccountDirectory {
  currencyOf(_accountId: string): Promise<Currency | null> {
    return Promise.resolve(null);
  }
}
