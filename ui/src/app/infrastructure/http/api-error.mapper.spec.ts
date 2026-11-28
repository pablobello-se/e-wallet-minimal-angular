import { mapApiError } from './api-error.mapper';

describe('mapApiError()', () => {
  it('sin respuesta (status 0) es un error de red', () => {
    expect(mapApiError(0, null, 'accounts')).toEqual({ kind: 'network' });
  });

  describe('400', () => {
    it('con { errors: [...] } es validación, con los campos rechazados', () => {
      const body = {
        errors: [
          { field: 'amount', message: 'amount must be >= 0.01' },
          { field: 'description', message: 'too long' },
        ],
      };

      expect(mapApiError(400, body, 'transfers')).toEqual({ kind: 'validation', fields: ['amount', 'description'] });
    });

    it('"Cannot transfer to the same account" es misma cuenta', () => {
      expect(mapApiError(400, { error: 'Cannot transfer to the same account' }, 'transfers')).toEqual({
        kind: 'same-account',
      });
    });

    it('"Transfers cannot be edited" es no editable', () => {
      expect(mapApiError(400, { error: 'Transfers cannot be edited' }, 'transaction')).toEqual({ kind: 'not-editable' });
    });

    it('otro { error } es validación sin campo', () => {
      expect(mapApiError(400, { error: 'Something else' }, 'transactions')).toEqual({ kind: 'validation', fields: [] });
    });
  });

  it('401 es sesión no autorizada (en el login: credenciales inválidas)', () => {
    expect(mapApiError(401, { error: 'Invalid token' }, 'accounts')).toEqual({ kind: 'unauthorized' });
    expect(mapApiError(401, { error: 'Invalid email or password' }, 'auth')).toEqual({ kind: 'unauthorized' });
  });

  describe('404', () => {
    it('al transferir, distingue cuenta destino de cuenta origen', () => {
      expect(mapApiError(404, { error: 'Destination account not found' }, 'transfers')).toEqual({
        kind: 'not-found',
        resource: 'destination-account',
      });
      expect(mapApiError(404, { error: 'Source account not found' }, 'transfers')).toEqual({
        kind: 'not-found',
        resource: 'source-account',
      });
    });

    it('el recurso sale del contexto del request', () => {
      expect(mapApiError(404, { error: 'Account not found' }, 'transactions')).toEqual({
        kind: 'not-found',
        resource: 'account',
      });
      expect(mapApiError(404, { error: 'Transaction not found' }, 'transaction')).toEqual({
        kind: 'not-found',
        resource: 'transaction',
      });
      expect(mapApiError(404, { error: 'Transfer not found' }, 'transfer')).toEqual({
        kind: 'not-found',
        resource: 'transfer',
      });
    });
  });

  it('422 es fondos insuficientes, sin depender del texto', () => {
    expect(mapApiError(422, { error: 'cualquier texto' }, 'transfers')).toEqual({ kind: 'insufficient-funds' });
  });

  it('500 con HTML es inesperado', () => {
    expect(mapApiError(500, '<!DOCTYPE html><html>Internal Server Error</html>', 'transfers')).toEqual({
      kind: 'unexpected',
    });
  });

  it('cualquier otro status es inesperado', () => {
    expect(mapApiError(503, null, 'accounts')).toEqual({ kind: 'unexpected' });
    expect(mapApiError(418, { error: 'teapot' }, 'accounts')).toEqual({ kind: 'unexpected' });
  });

  it('un cuerpo con formato inesperado no rompe el mapeo', () => {
    expect(mapApiError(400, 'texto plano', 'transactions')).toEqual({ kind: 'validation', fields: [] });
    expect(mapApiError(400, { errors: 'no es un array' }, 'transactions')).toEqual({ kind: 'validation', fields: [] });
  });
});
