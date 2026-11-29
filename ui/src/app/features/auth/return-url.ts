/**
 * A dónde volver después del login. Solo se aceptan rutas internas: un `returnUrl` armado por un tercero
 * (`?returnUrl=https://otro-sitio`) no puede llevar al usuario fuera de la app (open redirect).
 */
export function safeReturnUrl(raw: string | null): string {
  if (!raw) return '/';
  const isInternalPath = raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\');
  if (!isInternalPath) return '/';
  if (raw === '/login' || raw.startsWith('/login?')) return '/';
  return raw;
}
