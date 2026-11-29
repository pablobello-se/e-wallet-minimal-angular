import { safeReturnUrl } from './return-url';

describe('safeReturnUrl()', () => {
  it('acepta rutas internas de la app', () => {
    expect(safeReturnUrl('/transferir')).toBe('/transferir');
    expect(safeReturnUrl('/movimientos?cuenta=acc-1&pagina=2')).toBe('/movimientos?cuenta=acc-1&pagina=2');
  });

  it('sin returnUrl, va al inicio', () => {
    expect(safeReturnUrl(null)).toBe('/');
    expect(safeReturnUrl('')).toBe('/');
  });

  it('rechaza URLs externas: evita que un link armado redirija a otro sitio después del login', () => {
    expect(safeReturnUrl('https://sitio-malicioso.com')).toBe('/');
    expect(safeReturnUrl('//sitio-malicioso.com')).toBe('/');
    expect(safeReturnUrl('/\\sitio-malicioso.com')).toBe('/');
    expect(safeReturnUrl('javascript:alert(1)')).toBe('/');
  });

  it('no vuelve al login', () => {
    expect(safeReturnUrl('/login')).toBe('/');
    expect(safeReturnUrl('/login?returnUrl=/x')).toBe('/');
  });
});
