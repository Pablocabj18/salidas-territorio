/** Salones que se marcan en el mapa con una casita azul. Coordenadas en [longitud, latitud]. */
export const salones: Array<{ nombre: string; direccion: string; lngLat: [number, number] }> = [
  { nombre: "Salón de San Francisco", direccion: "Jonas Salk 541, San Francisco", lngLat: [-62.0914129, -31.4341224] },
  { nombre: "Salón de Frontera", direccion: "Calle 100 N.º 25, Frontera", lngLat: [-62.0685874, -31.4404111] },
];

export const casita = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 1.5 12H5v9.500h5v-6h4v6h5V12h3.500Z" fill="#fff"/></svg>';
