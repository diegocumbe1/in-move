import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isPublicPath } from '@/lib/public-paths';
import { SESSION_EXPIRED_MESSAGE } from '@/lib/session-expired';

/**
 * Cierre por inactividad: si pasan 7 días sin ninguna petición a la app, la
 * sesión se cierra. Supabase renueva el token con el refresh token en cada
 * petición (getUser) y ese refresh token no vence solo, así que este límite lo
 * pone la app con su propia cookie de "última actividad".
 */
const INACTIVITY_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;
const LAST_SEEN_COOKIE = 'inmove_last_seen';
/** No reescribe la cookie en cada petición: con un minuto de precisión basta. */
const LAST_SEEN_REFRESH_MS = 60 * 1000;
/**
 * La cookie dura más que el límite a propósito: si venciera a los 7 días, su
 * ausencia no distinguiría "inactivo" de "sesión anterior a este cambio".
 */
const LAST_SEEN_MAX_AGE_S = 400 * 24 * 60 * 60;

// Renueva la sesion en cada request y protege la app: sin sesion -> /login.
// No hay bypass: la subida de fotos va del navegador a Storage con políticas
// `authenticated`, así que sin sesión falla aunque el resto de la app funcione.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  let {
    data: { user },
  } = await supabase.auth.getUser();

  const now = Date.now();
  const lastSeen = Number(request.cookies.get(LAST_SEEN_COOKIE)?.value);
  const hasLastSeen = Number.isFinite(lastSeen) && lastSeen > 0;

  if (user && hasLastSeen && now - lastSeen > INACTIVITY_LIMIT_MS) {
    // `local`: revoca solo esta sesión (este dispositivo), no las demás del usuario.
    // signOut borra las cookies de Supabase vía setAll, sobre supabaseResponse.
    await supabase.auth.signOut({ scope: 'local' });
    supabaseResponse.cookies.delete(LAST_SEEN_COOKIE);
    user = null;
  } else if (user && (!hasLastSeen || now - lastSeen > LAST_SEEN_REFRESH_MS)) {
    // Sin cookie = recién ingresó (o sesión de antes de este cambio): empieza a contar desde ahora.
    supabaseResponse.cookies.set(LAST_SEEN_COOKIE, String(now), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: LAST_SEEN_MAX_AGE_S,
    });
  }

  const { pathname } = request.nextUrl;
  const isLogin = pathname.startsWith('/login');
  const isPublic = isPublicPath(pathname);

  // Los Server Actions se envían por POST a la URL actual, sea cual sea: ninguno
  // se ejecuta sin sesión, ni desde rutas públicas. Un redirect aquí no sirve: el
  // fetch lo seguiría hasta el HTML de /login y Next fallaría con un error genérico.
  // Con 401 + text/plain, Next relanza este texto y SessionExpiredGuard abre el modal.
  if (!user && request.method === 'POST' && request.headers.has('next-action')) {
    return withCookies(
      new NextResponse(SESSION_EXPIRED_MESSAGE, {
        status: 401,
        headers: { 'content-type': 'text/plain' },
      }),
      supabaseResponse,
    );
  }

  if (!user && !isPublic) {
    if (pathname.startsWith('/api/')) {
      return withCookies(NextResponse.json({ error: SESSION_EXPIRED_MESSAGE }, { status: 401 }), supabaseResponse);
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return withCookies(NextResponse.redirect(url), supabaseResponse);
  }

  if (user && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return withCookies(NextResponse.redirect(url), supabaseResponse);
  }

  return supabaseResponse;
}

/** Lleva a otra respuesta las cookies que dejó Supabase (token renovado o sesión cerrada). */
function withCookies(response: NextResponse, from: NextResponse): NextResponse {
  from.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}
