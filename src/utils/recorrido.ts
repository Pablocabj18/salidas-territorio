import type { EstadoCuadra, ProgresoCuadra } from "../types/domain";

export function estadoDelPeriodo(avance: ProgresoCuadra | undefined, desde: string): EstadoCuadra {
  return avance && avance.fecha >= desde ? avance.estado : "Pendiente";
}

export function validarVersion(actual: string | undefined, esperada?: string | null) {
  if (esperada !== undefined && (actual ?? null) !== esperada) {
    throw new Error("La cuadra cambió. Revisá su estado antes de volver a tocarla.");
  }
}
