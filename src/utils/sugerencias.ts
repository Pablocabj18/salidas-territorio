/** Los que hace más tiempo no se trabajan; primero los que no tienen ninguna fecha. */
export function sugerirTerritorios(territorios: Array<{ id: number; ultima?: string }>, ocupados: Set<number>, cantidad = 6) {
  return territorios
    .filter((t) => !ocupados.has(t.id))
    .sort((a, b) => (a.ultima ?? "").localeCompare(b.ultima ?? "") || a.id - b.id)
    .slice(0, cantidad);
}
