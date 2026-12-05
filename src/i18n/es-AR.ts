// All UI copy (docs/frontend.md). Rioplatense Spanish, as written in design/.

export const lobby = {
  title: "TIMBA",
  logo: { label: "Timba", word: "Timba!" },
  games: {
    truco: {
      title: ["Truco", "en vivo"],
      tagline: "De a 2 o de a 4 · señas sin censura",
      photo: "Tu foto acá",
      shout: "¡Cantame el envido, cobarde!",
      button: "Sala truco",
    },
    chess: { kicker: "Reinas estrictas", title: ["Ajedrez"], tagline: "Arrodillá tu rey ante mí", button: "Jaque ya" },
    sudoku: { title: ["Sudoku", "caliente"], tagline: "Meto un 9 donde vos no te animás", button: "Número 81" },
    garabato: {
      quote: "“Dibujame como una de tus chicas francesas”",
      title: ["Garabato"],
      tagline: "3 a 8 artistas pésimxs",
      button: "Pintar",
    },
  },
  adsLabel: "Anuncios",
  ads: [
    { style: "plain", title: ["Tortas aburridas"], text: "buscan pareja de truco.", footer: "Mesa 69 · 24 hs" },
    { style: "boxed", title: ["★ Sin plata ★", "★ Sin cuentas ★", "★ Sin vueltas ★"], footer: "Acceso inmediato" },
    { style: "photo", title: ["Osos tiernos"], text: "juegan sudoku de a cuatro.", photo: "Recorte B/N" },
    { style: "dark", title: ["Travos campeones"], text: "te ganan y te lo cuentan.", footer: "Revancha 00 24" },
    { style: "serif", title: ["Chicos sensibles"], text: "pierden al ajedrez y lloran lindo." },
    { style: "yellow", title: ["¿Bi? ¿Pan? ¿No sé?"], text: "Acá no se pregunta, se reparte." },
  ],
  coupon: {
    title: "✂ Recortá y entrá",
    alias: { label: "Alias", placeholder: "cómo te llaman" },
    pronouns: { label: "Pronombres", placeholder: "si querés" },
    code: { label: "Código de sala", placeholder: "K7PM4X" },
    rules: "Acepto las reglas: cero odio. Tengo 18 años o más.",
    button: "Enviar cupón",
  },
  starburst: "¡Llamá a tus amigas!",
  note: "Partidas gratis. En tu sala podés silenciar y expulsar. TIMBA, proyecto de portfolio.",
  rulesLink: "Cómo se juega y reglas",
  footer: ["Vení a perder conmigo,", "tramposx"],
} as const;

export const rules = {
  pageTitle: "TIMBA — Cómo se juega",
  title: "Cómo se juega",
  home: "Timba!",
  back: "Volver al lobby",
  games: [
    {
      id: "truco",
      nav: "Truco",
      title: "Truco",
      items: [
        "De a 2 o de a 4 en parejas, a 15 o 30 puntos. Sin flor.",
        "3 cartas por persona y hasta 3 bazas. Gana la mano quien gana 2.",
        "De mayor a menor: 1 espada, 1 basto, 7 espada, 7 oro, 3, 2, 1 copa y oro, 12, 11, 10, 7 copa y basto, 6, 5, 4.",
        "Truco, retruco y vale cuatro suben la mano a 2, 3 y 4 puntos.",
        "Envido: solo en la primera baza, antes de tirar tu carta. El envido está primero.",
        "Pardas: si la primera es parda decide la segunda; si las dos, la tercera; si las tres, gana la mano.",
        "De a 4: las señas llegan solo a tu pareja y pueden ser falsas.",
      ],
    },
    {
      id: "ajedrez",
      nav: "Ajedrez",
      title: "Ajedrez",
      items: [
        "Reglas clásicas, sin reloj. El color se sortea y se invierte en la revancha.",
        "Tocá una pieza y después una casilla marcada.",
        "Podés ofrecer tablas o rendirte.",
        "Tablas automáticas: ahogado, material insuficiente, triple repetición y cincuenta jugadas.",
      ],
    },
    {
      id: "sudoku",
      nav: "Sudoku",
      title: "Sudoku",
      items: [
        "De 1 a 4, sobre el mismo tablero.",
        "Cada fila, columna y caja lleva del 1 al 9 sin repetir.",
        "Se marcan los repetidos, no los errores.",
        "NOTAS es privado. Hay 3 pistas para todo el equipo.",
      ],
    },
    {
      id: "garabato",
      nav: "Garabato",
      title: "Garabato",
      items: [
        "De 3 a 8. Por turnos, una persona dibuja y el resto adivina en el chat.",
        "80 segundos por turno. Adivinar antes da más puntos.",
        "Quien dibuja suma por cada persona que acierta.",
        "Sin letras ni números en el dibujo.",
      ],
    },
  ],
  room: {
    id: "sala",
    nav: "La sala",
    title: "Las reglas de la sala",
    items: [
      "Cero odio.",
      "Quien arma la sala puede silenciar, expulsar y cerrarla.",
      "Podés ocultar a alguien solo en tu pantalla.",
      "No hay cuentas ni plata. La sala se borra si queda vacía 30 minutos.",
    ],
  },
} as const;

// System lines are composed by the room, so every client reads the same text.
export const chat = {
  arrived: (alias: string) => `${alias} entró a la sala`,
  left: (alias: string) => `${alias} se fue de la sala`,
  kicked: (alias: string) => `Sacaron a ${alias} de la sala`,
};
