import { describe, expect, it } from "vitest";
import type { Asignacion } from "../types/domain";
import { archivoCalendario, enlaceGoogleCalendar } from "./calendario";

const salida: Asignacion = { id: "a1", fecha: "2026-12-31", hora: "22:30", territorioId: 36, territorioIds: [36, 35], grupo: "", puntoEncuentro: "Flia. Núñez, Savio 349; timbre 2", encargado: "Juan", estado: "Programada" };
const url = "https://ejemplo.test/";

describe("agregar al calendario", () => {
  it("respeta la hora argentina aunque cambie el día en UTC", () => {
    const datos = new URL(enlaceGoogleCalendar(salida, url)).searchParams;
    expect(datos.get("dates")).toBe("20270101T013000Z/20270101T033000Z");
    expect(datos.get("location")).toBe(salida.puntoEncuentro);
    expect(datos.get("details")).toContain("Territorios: 35, 36\nEncargado: Juan");
  });

  it("arma un archivo válido, con comas escapadas y líneas cortas", () => {
    const archivo = archivoCalendario(salida, url, new Date("2026-12-28T12:00:00Z"));
    const lineas = archivo.split("\r\n");
    expect(lineas.every((linea) => new TextEncoder().encode(linea).length <= 75)).toBe(true);
    const completo = archivo.replace(/\r\n /g, "");
    expect(completo).toContain("DTSTART:20270101T013000Z");
    expect(completo).toContain("LOCATION:Flia. Núñez\\, Savio 349\\; timbre 2");
    expect(completo).toContain("TRIGGER:-PT1H");
    expect(completo).not.toMatch(/[^\r]\n/);
  });
});
