import { DomainError, offersRetry, sendOutcomeFromError } from './errors';

describe('errors', () => {
  describe('sendOutcomeFromError() — resultado de un envío que no devolvió éxito', () => {
    it('un rechazo de la API (4xx) es definitivo: la operación no se creó', () => {
      const rejections: DomainError[] = [
        { kind: 'validation', fields: ['amount'] },
        { kind: 'insufficient-funds' },
        { kind: 'not-found', resource: 'destination-account' },
        { kind: 'same-account' },
        { kind: 'not-editable' },
        { kind: 'unauthorized' },
      ];

      for (const error of rejections) {
        expect(sendOutcomeFromError(error)).toEqual({ kind: 'rejected', error });
      }
    });

    it('un error de red es un resultado desconocido: el POST pudo haberse ejecutado', () => {
      expect(sendOutcomeFromError({ kind: 'network' })).toEqual({ kind: 'unknown' });
    });

    it('un error inesperado del servidor (5xx) también es desconocido: pudo fallar después de crear', () => {
      expect(sendOutcomeFromError({ kind: 'unexpected' })).toEqual({ kind: 'unknown' });
    });
  });

  describe('offersRetry() — cuándo la UI ofrece "Reintentar"', () => {
    it('en lecturas, ante errores de red o inesperados', () => {
      expect(offersRetry({ kind: 'network' }, 'read')).toBe(true);
      expect(offersRetry({ kind: 'unexpected' }, 'read')).toBe(true);
    });

    it('en lecturas, no ante errores que reintentar no cambia', () => {
      expect(offersRetry({ kind: 'not-found', resource: 'account' }, 'read')).toBe(false);
      expect(offersRetry({ kind: 'unauthorized' }, 'read')).toBe(false);
    });

    it('nunca en un envío: reintentar algo que pudo ejecutarse lo duplicaría', () => {
      expect(offersRetry({ kind: 'network' }, 'write')).toBe(false);
      expect(offersRetry({ kind: 'unexpected' }, 'write')).toBe(false);
      expect(offersRetry({ kind: 'insufficient-funds' }, 'write')).toBe(false);
    });
  });
});
