import { nextPollStep, POLLING_DEFAULTS } from './polling-policy';

describe('polling-policy', () => {
  describe('nextPollStep()', () => {
    it('una transferencia recién creada (pending) espera el intervalo y vuelve a consultar', () => {
      expect(nextPollStep('pending', 0)).toEqual({ action: 'wait', delayMs: 500 });
    });

    it('sigue esperando mientras esté pending y no se agote el tiempo', () => {
      expect(nextPollStep('pending', 5000)).toEqual({ action: 'wait', delayMs: 500 });
    });

    it('termina cuando la transferencia se completa', () => {
      expect(nextPollStep('completed', 1500)).toEqual({ action: 'done', status: 'completed' });
    });

    it('termina cuando la transferencia falla (contemplado aunque la API hoy no lo emita)', () => {
      expect(nextPollStep('failed', 1500)).toEqual({ action: 'done', status: 'failed' });
    });

    it('un estado final gana aunque ya se haya agotado el tiempo', () => {
      expect(nextPollStep('completed', 20000)).toEqual({ action: 'done', status: 'completed' });
    });

    it('un error de red no significa que la transferencia falló: sigue consultando', () => {
      expect(nextPollStep('unknown', 3000)).toEqual({ action: 'wait', delayMs: 500 });
    });

    it('se agota al llegar al límite de tiempo', () => {
      expect(nextPollStep('pending', 15000)).toEqual({ action: 'gave-up' });
      expect(nextPollStep('unknown', 15000)).toEqual({ action: 'gave-up' });
    });

    it('justo antes del límite, todavía espera', () => {
      expect(nextPollStep('pending', 14999).action).toBe('wait');
    });

    it('la última espera se acorta para consultar justo en el límite, no después', () => {
      expect(nextPollStep('pending', 14800)).toEqual({ action: 'wait', delayMs: 200 });
    });

    it('acepta otra configuración: la política no depende del 1,5 s de la API', () => {
      const config = { intervalMs: 1000, timeoutMs: 3000 };

      expect(nextPollStep('pending', 0, config)).toEqual({ action: 'wait', delayMs: 1000 });
      expect(nextPollStep('pending', 3000, config)).toEqual({ action: 'gave-up' });
    });

    it('los valores por defecto son ~500 ms de intervalo y ~15 s de límite', () => {
      expect(POLLING_DEFAULTS).toEqual({ intervalMs: 500, timeoutMs: 15000 });
    });

    it('rechaza un tiempo transcurrido negativo', () => {
      expect(() => nextPollStep('pending', -1)).toThrowError(RangeError);
    });

    it('rechaza un intervalo o un límite que no sean positivos: garantiza que el seguimiento termine', () => {
      expect(() => nextPollStep('pending', 0, { intervalMs: 0, timeoutMs: 15000 })).toThrowError(RangeError);
      expect(() => nextPollStep('pending', 0, { intervalMs: -500, timeoutMs: 15000 })).toThrowError(RangeError);
      expect(() => nextPollStep('pending', 0, { intervalMs: 500, timeoutMs: 0 })).toThrowError(RangeError);
    });
  });
});
