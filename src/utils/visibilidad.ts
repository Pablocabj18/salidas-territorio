import type { DatosAplicacion, OpcionVisible, VisibilidadPublica } from "../types/domain";

export const opcionesVisibles: Array<{ id: OpcionVisible; titulo: string; detalle: string }> = [
  { id: "pedirTerritorio", titulo: "Pedir un territorio personal", detalle: "Si lo apagás, nadie puede mandar pedidos nuevos. Quien ya tiene uno lo sigue viendo." },
  { id: "verRecorrido", titulo: "Ver el recorrido de cualquier territorio", detalle: "Muestra las cuadras hechas y las que faltan. Los de la salida de hoy y los personales se pueden recorrer igual." },
  { id: "verSemana", titulo: "Ver la semana", detalle: "La planilla completa con todas las salidas." },
  { id: "mandarWhatsApp", titulo: "Mandar por WhatsApp", detalle: "El botón para compartir cada salida." },
];

/** Lo que nunca se configuró queda visible, como estaba antes de existir estas opciones. */
export function esVisible(configuracion: DatosAplicacion["configuracion"], opcion: OpcionVisible) {
  const guardada = configuracion.find((item): item is VisibilidadPublica => item.id === "visibilidad");
  return guardada?.[opcion] !== false;
}

export function conOpcion(configuracion: DatosAplicacion["configuracion"], opcion: OpcionVisible, visible: boolean): VisibilidadPublica {
  const guardada = configuracion.find((item): item is VisibilidadPublica => item.id === "visibilidad");
  return { ...guardada, id: "visibilidad", [opcion]: visible };
}
