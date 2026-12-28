import { describe, expect, it } from "vitest";
import { sugerirTerritorios } from "./sugerencias";

describe("sugerencia de territorios", () => {
  it("pone primero los más atrasados y deja afuera los ocupados", () => {
    const lista = [{ id: 1, ultima: "2026-12-01" }, { id: 2, ultima: "2026-09-01" }, { id: 3 }, { id: 4, ultima: "2026-08-01" }];
    expect(sugerirTerritorios(lista, new Set([4]), 2).map((t) => t.id)).toEqual([3, 2]);
  });
});
