import { describe, expect, it } from "vitest";
import { modoSegun } from "./instalar";

const base = { instalada: false, ofrece: false, agente: "", dedos: 0 };

describe("instalar la app", () => {
  it("elige botón o pasos según el teléfono", () => {
    expect(modoSegun({ ...base, ofrece: true, agente: "Android" })).toBe("boton");
    expect(modoSegun({ ...base, agente: "Mozilla/5.0 (Linux; Android 14)" })).toBe("android");
    expect(modoSegun({ ...base, agente: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" })).toBe("iphone");
    expect(modoSegun({ ...base, agente: "Mozilla/5.0 (Macintosh)", dedos: 5 })).toBe("iphone");
  });

  it("no ofrece nada si ya está instalada o no se puede", () => {
    expect(modoSegun({ ...base, instalada: true, ofrece: true })).toBe("no");
    expect(modoSegun({ ...base, agente: "Mozilla/5.0 (Macintosh)" })).toBe("no");
  });
});
