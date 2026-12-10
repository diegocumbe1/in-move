/**
 * Rutas accesibles sin sesión. Las usan el middleware (no redirige a /login) y
 * `SessionExpiredGuard` (no revisa la sesión ahí):
 * - /login
 * - /ficha/[id]    -> ficha pública del deportista
 * - /propuestas/*  -> propuestas comerciales que se comparten por enlace
 * - /grupo/[token] -> ficha grupal (solo datos generales) para el responsable del grupo
 * - /api/integrations/* -> la consume Lynko con su propia clave (LYNKO_SYNC_KEY), no con sesión
 */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname.startsWith('/login') ||
    pathname.startsWith('/ficha') ||
    pathname.startsWith('/propuestas') ||
    pathname.startsWith('/grupo/') ||
    pathname.startsWith('/api/integrations/')
  );
}
