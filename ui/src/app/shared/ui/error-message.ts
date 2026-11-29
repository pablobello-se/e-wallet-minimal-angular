import { DomainError } from '../../domain/errors';

/**
 * Mensaje para el usuario a partir de un error de dominio. Los textos son propios: el texto de la API
 * nunca se muestra. Cada pantalla puede usar uno más específico (por ejemplo, el 401 del login son
 * credenciales inválidas, no una sesión vencida).
 */
export function errorMessage(error: DomainError): string {
  switch (error.kind) {
    case 'validation':
      return 'Revisá los datos ingresados.';
    case 'insufficient-funds':
      return 'Fondos insuficientes.';
    case 'not-found':
      switch (error.resource) {
        case 'destination-account':
          return 'La cuenta destino no existe.';
        case 'source-account':
        case 'account':
          return 'La cuenta no existe.';
        case 'transaction':
          return 'El movimiento no existe.';
        case 'transfer':
          return 'La transferencia no existe.';
      }
      return 'No encontramos lo que buscabas.';
    case 'unauthorized':
      return 'Tu sesión expiró. Volvé a iniciar sesión.';
    case 'same-account':
      return 'La cuenta de origen y la de destino son la misma.';
    case 'not-editable':
      return 'Las transferencias no se pueden editar.';
    case 'network':
      return 'Sin conexión. Revisá tu conexión a internet.';
    case 'unexpected':
      return 'Ocurrió un error. Probá de nuevo en unos minutos.';
  }
}
