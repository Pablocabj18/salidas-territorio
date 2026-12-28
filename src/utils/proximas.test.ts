import { describe, expect, it } from "vitest";
import type { Asignacion } from "../types/domain";
import { agruparCercanos, colorDia, cuandoEs, proximasSalidas } from "./proximas";

const hoy = new Date("2026-12-28T10:00:00");
const salida = (id: string, fecha: string, hora: string, extra: Partial<Asignacion> = {}): Asignacion =>
  ({ id, fecha, hora, territorioId: 36, grupo: "", puntoEncuentro: "", estado: "Programada", ...extra });

describe("próximas salidas en el mapa", () => {
  it("ordena las que faltan esta semana y descarta las pasadas y las de la siguiente", () => {
    const lista = proximasSalidas([
      salida("tarde", "2026-12-28", "17:00"), salida("domingo siguiente", "2027-01-03", "09:00"), salida("ayer", "2026-12-27", "09:00"),
      salida("sabado", "2027-01-02", "09:40"), salida("temprano", "2026-12-28", "09:40"),
    ], hoy);
    expect(lista.map((a) => a.id)).toEqual(["temprano", "tarde", "sabado"]);
  });
  it("ignora las terminadas y las que no tienen territorio", () => {
    expect(proximasSalidas([
      salida("hecha", "2026-12-29", "09:00", { estado: "Completada" }), salida("zoom", "2026-12-29", "09:00", { tipo: "Telefonica" }),
      salida("sin", "2026-12-29", "09:00", { territorioId: undefined }),
    ], hoy)).toEqual([]);
  });
  it("escribe el día como se dice", () => {
    expect(cuandoEs("2026-12-28", "09:40", hoy)).toBe("Hoy 9:40");
    expect(cuandoEs("2026-12-29", "17:00", hoy)).toBe("Mañana 17:00");
    expect(cuandoEs("2027-01-04", "09:40", hoy)).toBe("Lunes 9:40");
  });
  it("agrupa vecinos, también encadenados, y separa los lejanos", () => {
    const p = (id: number, lat: number) => ({ id, lng: -62.1, lat });
    const grupos = agruparCercanos([p(1, -31.4), p(3, -31.408), p(2, -31.404), p(9, -31.44)]);
    expect(grupos.map((g) => g.map((x) => x.id).sort())).toEqual(expect.arrayContaining([[1, 2, 3], [9]]));
    expect(grupos).toHaveLength(2);
  });
});

describe("color de cada día", () => {
  it("usa un color distinto por día y lo repite la semana siguiente", () => {
    const semana = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
    expect(new Set(semana.map(colorDia)).size).toBe(7);
    expect(colorDia("2027-01-04")).toBe(colorDia("2026-12-28"));
  });
});
