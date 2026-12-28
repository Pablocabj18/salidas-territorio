import { describe, expect, it } from "vitest";
import type { Asignacion } from "../types/domain";
import { avisosVigentes, claveAviso, conAviso, textoSalida } from "./avisos";
import { proximasSalidas } from "./proximas";

const salida = (extra: Partial<Asignacion> = {}): Asignacion =>
  ({ id: "a", fecha: "2026-12-29", hora: "09:30", territorioId: 36, territorioIds: [36, 35], grupo: "", puntoEncuentro: "Savio 349", encargado: "Juan", estado: "Programada", ...extra });
const hoy = new Date("2026-12-28T12:00:00");

describe("avisos de cambios", () => {
  it("muestra solo los vigentes, en orden", () => {
    const lista = [salida(), salida({ id: "b", aviso: "x", fecha: "2026-12-30" }), salida({ id: "c", suspendida: true, fecha: "2026-12-28" }), salida({ id: "d", aviso: "x", fecha: "2026-12-27" }), salida({ id: "e", aviso: "x", fecha: "2027-01-04" })];
    expect(avisosVigentes(lista, hoy).map((a) => a.id)).toEqual(["c", "b"]);
  });

  it("no deja campos indefinidos al poner o quitar un aviso", () => {
    const con = conAviso(salida(), true, "  Por lluvia ");
    expect(con).toMatchObject({ suspendida: true, aviso: "Por lluvia" });
    expect(Object.keys(conAviso(con, false, " "))).toEqual(Object.keys(salida()));
    expect(claveAviso(con)).not.toBe(claveAviso(conAviso(con, true, "Otro motivo")));
  });

  it("deja de marcar en el mapa una salida suspendida", () => {
    expect(proximasSalidas([salida({ suspendida: true })], hoy)).toEqual([]);
    expect(proximasSalidas([salida({ aviso: "Cambió el lugar" })], hoy)).toHaveLength(1);
  });

  it("arma el mensaje de WhatsApp", () => {
    expect(textoSalida(salida())).toMatch(/^\*Salida del martes,? 29 de diciembre, 9:30 hs\*\nLugar: Savio 349\nTerritorios: 35, 36\nEncargado: Juan$/);
    expect(textoSalida(salida({ suspendida: true, aviso: "Por lluvia" }))).toMatch(/^\*Se suspende la salida del martes,? 29 de diciembre, 9:30 hs\*\nPor lluvia$/);
    expect(textoSalida(salida({ aviso: "Nuevo lugar" }))).toMatch(/^\*Cambio en la salida/);
  });
});
