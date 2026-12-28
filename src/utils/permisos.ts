import type { UsuarioSesion } from "../types/domain";

const PANELES_ADMIN = ["mas", "estadisticas", "informe"];

/**
 * Con Firebase solo manda el rol verificado: mientras carga o sin conexión nadie es administrador.
 * Sin Firebase (demostración local) se administra todo, salvo que se pida la vista de publicador.
 */
export function tienePermisoAdmin(rol: UsuarioSesion["rol"] | undefined, conFirebase: boolean, demo?: string) {
  return conFirebase ? rol === "administrador" : demo !== "publicador";
}

/** El correo identifica al administrador, así que siempre se compara sin espacios y en minúsculas. */
export function normalizarCorreo(correo: string) {
  return correo.trim().toLowerCase();
}

export function correoValido(correo: string) {
  return /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(normalizarCorreo(correo));
}

export function panelPermitido<T extends string>(panel: T, admin: boolean): T | "mapa" {
  return !admin && PANELES_ADMIN.includes(panel) ? "mapa" : panel;
}
