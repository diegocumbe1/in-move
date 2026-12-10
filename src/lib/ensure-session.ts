'use client';

import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { notifySessionExpired, SESSION_EXPIRED_MESSAGE } from '@/lib/session-expired';
import { createClient } from '@/lib/supabase/client';

/**
 * Comprueba la sesión ANTES de hacer algo que la necesite. `getUser` renueva el
 * token con el refresh token si venció y lo valida con Supabase. Devuelve false
 * solo si la sesión de verdad no existe: un fallo de red no se toma como sesión
 * vencida (ya fallará, con su propio mensaje, lo que venga después).
 */
export async function hasSession(): Promise<boolean> {
  const { data, error } = await createClient().auth.getUser();
  return Boolean(data.user) || isAuthRetryableFetchError(error);
}

/** Como {@link hasSession}, pero sin sesión abre el modal de sesión expirada y lanza. */
export async function ensureSession(): Promise<void> {
  if (await hasSession()) return;
  notifySessionExpired();
  throw new Error(SESSION_EXPIRED_MESSAGE);
}
