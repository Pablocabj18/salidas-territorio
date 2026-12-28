import { casita } from "../data/salones";
import type { OpcionVisible } from "../types/domain";

/** `si` evita explicar botones que un administrador ocultó. */
type Condicion = OpcionVisible | "misTerritorios";
type Tema = { titulo: string; si?: Condicion; pasos: Array<{ texto: string; dibujo?: string; si?: Condicion }>; ir: { panel: string; texto: string } };

const boton = (texto: string, clase = "") => `<span class="dibujo-boton ${clase}">${texto}</span>`;

const mapaCuadras = `<svg viewBox="0 0 240 110" class="dibujo-mapa">
  <g stroke="#fff" stroke-width="4"><rect x="4" y="4" width="114" height="49" rx="4" fill="#24935b"/><rect x="122" y="4" width="114" height="49" rx="4" fill="#3182ec"/><rect x="4" y="57" width="114" height="49" rx="4" fill="#3182ec"/><rect x="122" y="57" width="114" height="49" rx="4" fill="#3182ec"/></g>
  <g fill="#fff" font-size="20" font-weight="700" text-anchor="middle"><text x="61" y="36">✓ C1</text><text x="179" y="36">C2</text><text x="61" y="89">C3</text><text x="179" y="89">C4</text></g></svg>`;

const mapaSalida = `<svg viewBox="0 0 240 110" class="dibujo-mapa">
  <g stroke="#fff" stroke-width="4" fill="#dfe3dc"><rect x="4" y="30" width="74" height="76" rx="4"/><rect x="162" y="30" width="74" height="76" rx="4"/></g>
  <rect x="83" y="32" width="74" height="72" rx="3" fill="#8fb7d9" stroke="#1f6fb2" stroke-width="4"/>
  <g font-size="20" font-weight="700" text-anchor="middle" fill="#2e2400"><text x="41" y="76">35</text><text x="120" y="76">36</text><text x="199" y="76">37</text></g>
  <path d="M96 4V50" stroke="#1f6fb2" stroke-width="3"/><circle cx="96" cy="50" r="5" fill="#1f6fb2" stroke="#fff" stroke-width="2"/><path d="M95 3H208L199 16L208 29H95Z" fill="#1f6fb2"/><text x="147" y="22" font-size="16" font-weight="700" text-anchor="middle" fill="#fff">Lunes 9:40</text></svg>`;

const temas: Tema[] = [
  {
    titulo: "Ver la próxima salida",
    pasos: [
      { texto: "Tocá <b>Salidas</b> en el menú. Vas a ver el día, la hora y el lugar de encuentro." },
      { texto: "Si no sabés llegar, tocá <b>Cómo llegar</b>. Se abre el mapa del teléfono.", dibujo: boton("Cómo llegar", "claro") },
      { texto: "Para que el teléfono te la recuerde, tocá <b>Agregar al calendario</b>. Aparece en las salidas de los próximos días.", dibujo: boton("Agregar al calendario", "claro") },
      { si: "mandarWhatsApp", texto: "Para contarle a alguien, tocá <b>Mandar por WhatsApp</b> y elegí a quién.", dibujo: boton("Mandar por WhatsApp", "claro") },
      { texto: "Si una salida se suspende o cambia, te lo avisamos al abrir la app. También lo vas a ver en <b>Salidas</b>." },
      { texto: "En el <b>Mapa</b>, los territorios de esta semana están pintados y tienen una banderita con el día y la hora. Cada día tiene su color.", dibujo: mapaSalida },
      { texto: "Las <b>casitas azules</b> del mapa son los salones. Tocá una para ver la dirección y cómo llegar.", dibujo: `<span class="salon-mapa">${casita}</span>` },
    ],
    ir: { panel: "planificacion", texto: "Ver las salidas" },
  },
  {
    titulo: "Pedir un territorio",
    si: "pedirTerritorio",
    pasos: [
      { texto: "Tocá <b>Mapa</b> y después el territorio que querés. También podés escribir su número arriba." },
      { texto: "Tocá <b>Pedir territorio</b>. La primera vez te va a pedir que ingreses con tu cuenta de Google.", dibujo: boton("Pedir territorio") },
      { texto: "Poné tu nombre, hasta qué día lo vas a usar, y tocá <b>Enviar pedido</b>.", dibujo: boton("Enviar pedido", "oscuro") },
      { texto: "Esperá la respuesta. Cuando llegue, vas a ver un número rojo en <b>Mis territorios</b>.", dibujo: '<span class="dibujo-aviso">Mis territorios <b class="nav-aviso">1</b></span>' },
    ],
    ir: { panel: "mapa", texto: "Elegir un territorio" },
  },
  {
    titulo: "Marcar las cuadras",
    si: "misTerritorios",
    pasos: [
      { texto: "Cuando te aprueben el territorio, entrá en <b>Mis territorios</b> y tocá el botón verde <b>Recorrer territorio</b>.", dibujo: boton("Recorrer territorio 36") },
      { texto: "Al terminar una cuadra, tocala en el mapa. Las azules faltan y las verdes ya están hechas.", dibujo: mapaCuadras },
      { texto: "¿Te equivocaste? Tocá <b>Deshacer cuadra</b> antes de marcar otra.", dibujo: boton("Deshacer cuadra 1", "claro") },
      { texto: "Para salir, tocá <b>Terminar</b>. Lo que marcaste queda guardado y podés seguir otro día con <b>Pausar y salir</b>.", dibujo: boton("Terminar") },
      { texto: "Cuando completes todo el territorio, tocá <b>Ya lo terminé</b> en <b>Mis territorios</b>.", dibujo: boton("Ya lo terminé", "oscuro") },
    ],
    ir: { panel: "propios", texto: "Ver mis territorios" },
  },
];

/** Guía para quienes usan poco la tecnología. Los textos entre negritas deben coincidir con los botones reales. */
export function panelAyuda(abierto: number, instalar = "", visible: (condicion: Condicion) => boolean = () => true) {
  return `<div class="detail-head"><h2>Ayuda</h2></div>
    <p class="panel-help">Tocá lo que quieras hacer.</p>
    ${temas.map((tema, i) => tema.si && !visible(tema.si) ? "" : `<details class="ayuda-tema" name="ayuda" data-ayuda="${i}" ${i === abierto ? "open" : ""}>
      <summary><span>${tema.titulo}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
      <ol>${tema.pasos.filter((paso) => !paso.si || visible(paso.si)).map((paso) => `<li><p>${paso.texto}</p>${paso.dibujo ? `<div class="ayuda-dibujo" aria-hidden="true">${paso.dibujo}</div>` : ""}</li>`).join("")}</ol>
      <button class="walk-link" data-panel="${tema.ir.panel}">${tema.ir.texto}</button>
    </details>`).join("")}
    ${instalar}
    <a class="walk-link secondary" href="https://www.jw.org/finder?wtlocale=S&amp;bible=40024014" target="_blank" rel="noopener noreferrer">Leer Mateo 24:14 en jw.org</a>`;
}
