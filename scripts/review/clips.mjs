// Clips for the outside reviewer that are not a story's step: free views,
// the map's interactions, the other pages and the games. record.mjs runs
// `setup` before the recording and `run` during it; `expect` is what the
// reviewer is told the clip should show, taken from AGENTS.md and the plans.
// `size` is the page's own size (1280x720 for the map, 1920x1080 for the rest).
// `p` is record.mjs's hands on the page: tap, press, drag, wheel, key, type.
import { readFileSync } from "node:fs";

const MAP = "/estudio/mapa?medir";

// The map at a year, a place and a distance (1 = 10 km), everything arrived.
const go = async (p, year, place, distance) => {
  await p.js(`mapa.setYear(${year}); mapa.scene.flyTo([${JSON.stringify(place)}], { distance: ${distance} }); await sleep(6000);`);
  await p.settle(90000);
};
// The view at `back` from the point looked at, `up` high (world units).
const pose = (p, back, up) =>
  p.js(`const { controls: c, camera } = mapa.scene.debug(); camera.position.set(c.target.x, c.target.y + ${up}, c.target.z + ${back}); c.update(); await sleep(2500);`);

/** A point of the screen, near its middle first, where a tap would pick `type` ("person", "landmark", "kind"...). */
const pointOf = (p, type) =>
  p.js(`const at = []; for (let x = 120; x < 1180; x += 14) for (let y = 110; y < 600; y += 14) at.push([x, y]);
    at.sort((a, b) => Math.hypot(a[0] - 640, a[1] - 360) - Math.hypot(b[0] - 640, b[1] - 360));
    for (const [x, y] of at) if (document.elementFromPoint(x, y)?.tagName === "CANVAS" && mapa.scene.inspect.peekAt(x, y)?.type === ${JSON.stringify(type)}) return [x, y];
    return null;`);
const tapA = async (p, type) => {
  const at = await pointOf(p, type);
  if (!at) throw new Error(`no ${type} in view`);
  await p.tap(...at);
  p.note(`tapped a ${type}: ${await p.text().then((t) => t.slice(-160).replaceAll("\n", " | "))}`);
};

// The trivia questions, read as text (the files are JSON inside a TS module).
const questions = ["questions.ts", "questions-new.ts"].flatMap((f) => {
  const text = readFileSync(new URL(`../../src/data/${f}`, import.meta.url), "utf8");
  return new Function(`return ${text.slice(text.indexOf("[] = ") + 5)}`)();
});
const asked = async (p) => {
  for (let i = 0; i < 60; i++, await p.sleep(100)) {
    const h = await p.js(`return [...document.querySelectorAll("h2")].map((e) => e.textContent);`);
    const q = questions.find((x) => h.includes(x.question));
    if (q) return q;
  }
  throw new Error("no question on screen");
};
const letter = async (p, right) => {
  const q = await asked(p);
  return "abcdefg"[right ? q.correctAnswerIndex : (q.correctAnswerIndex + 1) % q.answers.length];
};
const answerRight = async (p, next = /^(Siguiente pregunta|Turno de)/) => {
  await p.key(await letter(p, true));
  p.note("right answer");
  await p.sleep(2200);
  await p.press(next);
  await p.sleep(1800);
};
const start = async (p, teams) => {
  if (teams) await p.press(/Dos equipos/);
  await p.sleep(800);
  await p.press(/^¡Comenzar!/);
  await p.sleep(2500);
};
const keys = async (p, list, gap) => {
  for (const k of list) {
    await p.key(k);
    p.note(`key ${k}`);
    await p.sleep(gap);
  }
};

// The rosco's letters without an answer yet, the current one included.
const lettersLeft = (p) => p.js(`return [...document.querySelectorAll("div")].filter((e) => /^[A-ZÑ]$/.test(e.textContent) && /border-violet-100|bg-violet-500/.test(e.className)).length;`);

const TRIVIA = "Trivia: a ladder of 15 questions; every fifth secures an animal prize. A question has a 60 s clock and coloured options.";
const ROSCO = "Rosco: a wheel of letters, one definition per letter, 180 seconds on the clock in the middle. A right word turns its letter green, a wrong one red; a passed letter stays unanswered and comes back after the others. The score in the wheel counts the right ones.";
const QUIEN = "¿Quién soy?: a Bible character is guessed from 5 clues, hardest first; guessing on clue 1 gives 5 points, on clue 5 gives 1. Each clue has 15 seconds, counted from when it has been read aloud (the recording has no sound, so a wait before the countdown is right).";

export const CLIPS = {
  // The recorder's own test: a word that shows at a known second.
  planted: {
    path: "/",
    secs: 12,
    run: async (p) => {
      await p.sleep(7300);
      await p.js(`const d = document.createElement("div"); d.textContent = "MEMBRILLO"; d.style.cssText = "position:fixed;left:400px;top:300px;z-index:99999;background:#fff;color:#000;font:bold 70px sans-serif;padding:10px"; d.id = "planted"; document.documentElement.append(d);`);
      p.note("MEMBRILLO shown");
      await p.sleep(2000);
      await p.js(`document.getElementById("planted").remove();`);
      p.note("MEMBRILLO gone");
    },
  },

  // --- Free views ---------------------------------------------------------
  "vista-jerusalen": {
    path: MAP,
    secs: 18,
    expect: "Jerusalén in the year 30 E.C. seen from about 1 km while the camera circles it slowly: a walled city on hills with the temple on its great platform, houses standing on the ground, people small. Nothing else happens.",
    setup: (p) => go(p, 30, "jerusalen", 0.1),
    run: (p) =>
      p.js(`const { controls: c, camera } = mapa.scene.debug(); const t0 = performance.now(); const dx = camera.position.x - c.target.x, dz = camera.position.z - c.target.z, y = camera.position.y;
        const f = () => { const a = ((performance.now() - t0) / 1000) * 0.1; camera.position.set(c.target.x + dx * Math.cos(a) - dz * Math.sin(a), y, c.target.z + dx * Math.sin(a) + dz * Math.cos(a)); c.update(); if (a < 1.8) requestAnimationFrame(f); }; f();`),
  },
  "vista-anos": {
    path: MAP,
    secs: 25,
    expect: "Jerusalén from about 1 km. At 2 s the year changes from 30 E.C. to 1000 a.E.C.: the large city with Herod's temple gives way to a much smaller town on the south-east ridge. At 13 s the year goes back to 30 E.C. and the large city and its temple return. The bar at the bottom shows the year. Buildings may take a few seconds to arrive after each change.",
    setup: (p) => go(p, 30, "jerusalen", 0.1),
    run: async (p) => {
      await p.sleep(2000);
      await p.js("mapa.setYear(-1000);");
      p.note("year -1000");
      await p.sleep(11000);
      await p.js("mapa.setYear(30);");
      p.note("year 30");
    },
  },

  // --- The map's interactions ----------------------------------------------
  "mapa-tocar": {
    path: MAP,
    secs: 20,
    expect: "In a street of Jerusalén a person is tapped (magenta ring): the person is marked and a card says what kind of person it is. The card is closed with its X at about 7 s. Then something else is tapped (a building, a gate or another thing of the street), and its own card opens with its name and a short text.",
    setup: async (p) => {
      await go(p, 30, "jerusalen", 0.1);
      // Beside one of the town's people, tried until one can be tapped: the place's own point is the bare court of the temple.
      for (let i = 0; i < 12; i++) {
        await p.js(`const { towns, controls: c, camera, groundAt } = mapa.scene.debug(); const all = towns.people("jerusalen"); const a = all[Math.floor(all.length * ${(i + 0.5) / 12})]; if (!a) throw new Error("no people"); const y = groundAt(a.x, a.z) ?? a.inst.position.y; c.target.set(a.x, y + 0.0001, a.z); camera.position.set(a.x, y + 0.0008, a.z + 0.0018); c.update(); await sleep(4000);`);
        if ((await pointOf(p, "kind")) && ((await pointOf(p, "landmark")) || (await pointOf(p, "gate")))) break;
      }
      await p.settle(60000);
    },
    run: async (p) => {
      await p.sleep(1000);
      await tapA(p, "kind");
      await p.sleep(6000);
      await p.press(/^Cerrar$/);
      await p.sleep(2000);
      await tapA(p, "landmark").catch(() => tapA(p, "gate")).catch(() => tapA(p, "kind"));
    },
  },
  "mapa-lugar": {
    path: MAP,
    secs: 20,
    expect: "«Buscar lugar» is pressed, «Belén» is typed and a list of matches shows under the field; Enter chooses the first. The camera flies to Belén and a panel for the place opens with its events. At about 12 s the panel is closed.",
    setup: (p) => go(p, 30, "jerusalen", 8),
    run: async (p) => {
      await p.sleep(800);
      await p.press(/^Buscar lugar$/);
      await p.sleep(900);
      for (const c of "Belén") {
        await p.type(c);
        await p.sleep(180);
      }
      await p.sleep(1500);
      await p.key("Enter");
      p.note("Enter");
      await p.sleep(8000);
      await p.press(/^Cerrar$/);
    },
  },
  "mapa-tiempo": {
    path: MAP,
    secs: 30,
    expect: "The timeline at the bottom is dragged from the time of Jesús back to the time of the patriarchs and then forward again to the kings. The year in the bar follows the drag, the events named follow the year, and routes, territories and town names on the map change with it.",
    setup: (p) => go(p, 30, "jerusalen", 30),
    run: async (p) => {
      const at = await p.js(`const r = document.querySelector('input[type=range][aria-label="Año"]'); const b = r.getBoundingClientRect(); const x = (f) => b.x + 8 + (b.width - 16) * f; return { now: x(r.value / r.max), a: x(0.35), b: x(0.6), y: b.y + b.height / 2 };`);
      await p.sleep(1000);
      await p.drag(at.now, at.y, at.a, at.y, 2500);
      p.note("dragged back");
      await p.sleep(4000);
      await p.drag(at.a, at.y, at.b, at.y, 2000);
      p.note("dragged forward");
    },
  },
  "mapa-territorios": {
    path: MAP,
    secs: 20,
    expect: "Territories are switched on with their key (T): the lands of the time of the kings (about 1000 a.E.C.) get their colours, borders and names. The land itself is tapped (magenta ring) and the card of its territory opens. While they are off, the lands keep a faint tint: that is intended. Then territories are switched off and their colours go faint again.",
    setup: (p) => go(p, -1000, "jerusalen", 25),
    run: async (p) => {
      await p.sleep(1500);
      await p.key("t");
      p.note("T");
      await p.sleep(5000);
      await tapA(p, "territory");
      await p.sleep(5000);
      await p.key("t");
      p.note("T again");
    },
  },
  "mapa-paneles": {
    path: MAP,
    secs: 26,
    expect: "The map's tools are opened one after another: Capas, Hora y clima, Sonido, Ajustes. Each opens a small panel of its own near its button, the one before closes, and nothing is cut off by the edge of the screen. Escape closes the last. Then «Historias» opens the list of stories, «jonás» is typed and only matching stories stay, and Escape or the X closes it.",
    setup: (p) => go(p, 30, "jerusalen", 4),
    run: async (p) => {
      await p.sleep(800);
      for (const t of ["Capas", "Hora y clima", "Sonido", "Ajustes"]) {
        await p.press(new RegExp(`^${t}$`));
        p.note(t);
        await p.sleep(2700);
      }
      await p.key("Escape");
      await p.sleep(1200);
      await p.press(/^Historias$/);
      p.note("Historias");
      await p.sleep(2500);
      await p.press(/^Buscar historia/);
      for (const c of "jonás") {
        await p.type(c);
        await p.sleep(160);
      }
      await p.sleep(2500);
      await p.press(/^Cerrar$/);
    },
  },
  "mapa-clima": {
    path: MAP,
    secs: 24,
    expect: "Jerusalén from about 1 km. The hour of the day goes from noon to sunset and into night: the light warms, shadows grow long, the sky darkens and lamps show. Then a storm is set: clouds, rain and a grey light.",
    setup: async (p) => {
      await go(p, 30, "jerusalen", 0.1);
      await p.js("mapa.scene.setTime(12, false); await sleep(1500);");
    },
    run: async (p) => {
      await p.js(`for (let h = 12; h <= 22; h += 0.1) { mapa.scene.setTime(h, false); await sleep(110); }`);
      p.note("22:00");
      await p.sleep(1500);
      await p.js(`mapa.scene.setTime(14, false); mapa.weather.setWeatherMode("storm");`);
      p.note("14:00, storm");
    },
  },
  "mapa-mover": {
    path: MAP,
    secs: 22,
    expect: "The map is moved by hand: dragged sideways, zoomed in with the wheel toward the middle in steps, then zoomed out again. The ground gets finer as the camera nears and stays whole: no holes, no tiles missing for long, names of places do not pile on each other.",
    setup: (p) => go(p, 30, "jerusalen", 10),
    run: async (p) => {
      await p.sleep(800);
      await p.drag(760, 380, 520, 330, 2000);
      p.note("dragged");
      await p.sleep(800);
      for (let i = 0; i < 14; i++) {
        await p.wheel(640, 360, -120);
        await p.sleep(420);
      }
      p.note("zoomed in");
      await p.sleep(3000);
      for (let i = 0; i < 14; i++) {
        await p.wheel(640, 360, 120);
        await p.sleep(350);
      }
      p.note("zoomed out");
    },
  },
  "mapa-hoy": {
    path: MAP,
    secs: 16,
    expect: "«Hoy» is pressed: the map changes to the countries, borders and cities of today, with their names. Pressed again at about 9 s, it goes back to the Bible map of 30 E.C.",
    setup: (p) => go(p, 30, "jerusalen", 40),
    run: async (p) => {
      await p.sleep(1000);
      await p.press(/^Hoy$/);
      p.note("Hoy");
      await p.sleep(7500);
      await p.press(/^Hoy$/);
      p.note("Hoy again");
    },
  },
  "mapa-menu": {
    path: MAP,
    secs: 18,
    expect: "A right press on the map near Jerusalén opens a small menu at that point («¿Qué es esto?», «Caminar aquí» and others). «Caminar aquí» is chosen: the camera goes down to a person's height and stands on the ground among the houses, then walks forward.",
    setup: (p) => go(p, 30, "jerusalen", 0.1),
    run: async (p) => {
      await p.sleep(1000);
      const b = { x: 700, y: 420, button: "right", clickCount: 1 };
      await p.page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...b });
      await p.page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...b });
      p.note("right press");
      await p.sleep(3000);
      await p.press(/^Caminar aquí/);
      p.note("Caminar aquí");
      await p.sleep(5000);
      await p.page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
      await p.sleep(5000);
      await p.page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
    },
  },
  "mapa-historia": {
    path: MAP,
    secs: 26,
    expect: "«Historias» is opened and the story of Jonás chosen from the list: the list closes and a story card opens with step 1 of 3. The next step is pressed at about 14 s: the card changes to step 2 of 3 and the camera follows the new scene. At about 22 s the story is closed with its X and the normal map controls come back.",
    setup: (p) => go(p, 30, "jerusalen", 8),
    run: async (p) => {
      await p.sleep(800);
      await p.press(/^Historias$/);
      await p.sleep(2000);
      await p.press(/^Buscar historia/);
      await p.type("jonás");
      await p.sleep(1500);
      await p.js(`const b = [...document.querySelectorAll('[aria-label="Historias"] button')].find((e) => /Jonás/.test(e.textContent)); const r = b.getBoundingClientRect(); window.__at = [r.x + r.width / 2, r.y + r.height / 2];`);
      await p.tap(...(await p.js("return window.__at;")));
      p.note("story chosen");
      await p.sleep(9500);
      await p.press(/^Paso siguiente/);
      p.note("next step");
      await p.sleep(8000);
      await p.press(/^Salir de la historia/);
      p.note("closed");
    },
  },

  // --- The other pages -----------------------------------------------------
  "persona-enlace": {
    path: "/estudio/genealogia?persona=david",
    secs: 40,
    expect: "The genealogy open on David (Familia: David in the middle with parents above, wives beside and children below, every card labelled with its role). The link to the map is pressed: the map opens following David, with his places and route. (The map's own loading screen shows for some seconds.)",
    run: async (p) => {
      await p.sleep(4000);
      await p.press(/ver en el mapa/i);
      p.note("to the map");
    },
  },
  "genealogia-familia": {
    path: "/estudio/genealogia?persona=jacob",
    secs: 22,
    expect: "Genealogía, view Familia, with Jacob: his parents above, his wives beside him, his children below, each card labelled with its role. A child is pressed and becomes the person in the middle with his own family around him. Then «rut» is typed in the search, matches are listed, and the first is chosen: Rut takes the middle.",
    run: async (p) => {
      await p.sleep(3000);
      await p.press(/Judá/);
      p.note("Judá");
      await p.sleep(5000);
      await p.press(/^Buscar persona$/);
      for (const c of "rut") {
        await p.type(c);
        await p.sleep(200);
      }
      await p.sleep(2000);
      await p.press(/^Rut/);
      p.note("Rut");
    },
  },
  "genealogia-arbol": {
    path: "/estudio/genealogia?persona=david",
    secs: 22,
    expect: "Genealogía of David. «Árbol» is pressed: a tree of the family with lines from parents to children. It is zoomed out and in with its buttons. Then «Línea del tiempo» is pressed: the people as bars along a scale of years, with their names readable and not over each other.",
    run: async (p) => {
      await p.sleep(1500);
      await p.press(/Árbol$/);
      p.note("Árbol");
      await p.sleep(4000);
      await p.press(/^Alejar$/);
      await p.sleep(1500);
      await p.press(/^Acercar$/);
      await p.sleep(2500);
      await p.press(/Línea del tiempo$/);
      p.note("Línea del tiempo");
    },
  },
  inicio: {
    path: "/",
    secs: 24,
    expect: "The home page: three game cards (Trivia, Rosco, ¿Quién soy?) and two study tools. The page is scrolled to its foot, and the button that saves the games for use without internet is pressed: it shows its progress growing, and at the end says the games are ready («✅ Juegos listos sin internet»), if it ends in the clip.",
    run: async (p) => {
      await p.sleep(3000);
      await p.wheel(640, 400, 700);
      await p.sleep(1500);
      await p.press(/Guardar los juegos/);
      p.note("save games");
    },
  },

  // --- The games -----------------------------------------------------------
  "trivia-empezar": {
    path: "/trivia",
    secs: 24,
    expect: `${TRIVIA} The setup screen, then «¡Comenzar!»: question 1 of 15. Two right answers (the option turns green, «¡Correcto!» with points, then the next question; the ladder at the top moves one step each time), then a wrong one: «¡Perdiste!» and the right answer are shown, and the individual game is over.`,
    run: async (p) => {
      await p.sleep(1500);
      await start(p);
      await p.sleep(1000);
      await answerRight(p);
      await answerRight(p);
      await p.key(await letter(p, false));
      p.note("wrong answer");
    },
  },
  "trivia-premio": {
    path: "/trivia",
    secs: 24,
    expect: `${TRIVIA} From question 5: the fifth right answer secures the first prize («¡Aseguraste...!»). Question 6 comes and is answered wrong: the game is lost, but the secured prize is kept and its screen shows the animal's photo and name with the points.`,
    setup: async (p) => {
      await start(p);
      for (let i = 0; i < 4; i++) await answerRight(p);
    },
    run: async (p) => {
      await p.sleep(1500);
      await p.key(await letter(p, true));
      p.note("fifth right answer");
      await p.sleep(4000);
      await p.press(/^Siguiente pregunta/);
      await p.sleep(3000);
      await p.key(await letter(p, false));
      p.note("wrong answer");
      await p.sleep(5000);
      await p.press(/premio|Llevar|Ver/i);
      p.note("to the prize");
    },
  },
  "trivia-ganar": {
    path: "/trivia",
    secs: 22,
    expect: `${TRIVIA} The last question, 15 of 15, is answered right: «¡Correcto!» and that all questions were answered, then «Ver premio» opens the great prize with its photo, «¡Ganaste ...!», 15 de 15 and the points, and a new-record badge.`,
    setup: async (p) => {
      await start(p);
      for (let i = 0; i < 14; i++) await answerRight(p);
    },
    run: async (p) => {
      await p.sleep(2000);
      await p.key(await letter(p, true));
      p.note("fifteenth right answer");
      await p.sleep(5000);
      await p.press(/^Ver premio/);
      p.note("Ver premio");
    },
  },
  "trivia-comodines": {
    path: "/trivia",
    // As on a small laptop, for once.
    size: [1280, 720],
    secs: 30,
    expect: `${TRIVIA} Each lifeline works once per game and is greyed out after. «50/50» takes away half of the wrong options (rounded up) and the rest keep their letters. «Llamada» opens a 30-second countdown while the question's clock stands still; it is ended early. «Público» opens a panel to count the room's votes; three are added, the results show, and it is closed. Then the space bar pauses: the options are hidden («???») and the clock stops, and pressing again brings them back.`,
    setup: (p) => start(p),
    run: async (p) => {
      await p.sleep(1500);
      await p.press(/^50\/50/);
      p.note("50/50");
      await p.sleep(4000);
      await p.press(/^Llamada/);
      p.note("Llamada");
      await p.sleep(5000);
      await p.press(/^Terminar llamada/);
      await p.sleep(2000);
      await p.press(/^Público/);
      p.note("Público");
      await p.sleep(1500);
      for (let i = 0; i < 3; i++) await p.press(/^Agregar un voto/);
      await p.press(/^Ver resultados/);
      await p.sleep(3500);
      await p.press(/^(Volver|Seguir|Continuar|Cerrar)/);
      p.note("vote closed");
      await p.sleep(2000);
      await p.key(" ");
      p.note("pause");
      await p.sleep(3000);
      await p.key(" ");
      p.note("resume");
    },
  },
  "trivia-equipos": {
    path: "/trivia",
    secs: 26,
    expect: `${TRIVIA} Teams mode: two teams take turns, the one whose turn it is highlighted. Equipo 1 answers right and gets points; the turn goes to Equipo 2, who answers wrong: «¡Incorrecto!» with the right answer, no points, and the game goes on with Equipo 1's turn.`,
    run: async (p) => {
      await p.sleep(1200);
      await start(p, true);
      await p.sleep(1500);
      await answerRight(p);
      await p.sleep(1500);
      await p.key(await letter(p, false));
      p.note("team 2 wrong");
      await p.sleep(5000);
      await p.press(/^Turno de/);
    },
  },
  "trivia-tiempo": {
    path: "/trivia",
    secs: 22,
    expect: `${TRIVIA} The last seconds of a question nobody answers: from 10 s the number turns red and beats; at 0 «¡Se acabó el tiempo!» shows with the right answer and the individual game is over.`,
    setup: async (p) => {
      await start(p);
      await p.sleep(43000);
    },
    run: async () => {},
  },
  "rosco-jugar": {
    path: "/rosco",
    secs: 24,
    expect: `${ROSCO} From the setup screen: right, right, pass, wrong, right, right.`,
    run: async (p) => {
      await p.sleep(1200);
      await start(p);
      await p.sleep(2000);
      await keys(p, ["c", "c", "p", "i", "c", "c"], 2300);
    },
  },
  "rosco-final": {
    path: "/rosco",
    secs: 22,
    expect: `${ROSCO} The last letters of a full round: after the last word is marked right the round ends at once with its result (how many of how many, the wrong ones listed), and as enough words were right there is a prize to open, with its photo.`,
    setup: async (p) => {
      await start(p);
      for (let i = 0; (await lettersLeft(p)) > 4; i++) {
        await p.key(i === 3 || i === 9 ? "i" : "c");
        await p.sleep(250);
      }
    },
    run: async (p) => {
      await p.sleep(1000);
      for (let i = 0; i < 12; i++) {
        if (await p.js(`return [...document.querySelectorAll("button")].some((b) => /premio|Volver a jugar/.test(b.textContent));`)) break;
        await p.key("c");
        p.note("right");
        await p.sleep(1400);
      }
      await p.sleep(4500);
      await p.press(/Ver mi premio/);
      p.note("prize");
    },
  },
  "rosco-tiempo": {
    path: "/rosco",
    secs: 28,
    expect: `${ROSCO} The clock running out: amber under 30 s, red and beating in the last 10; at 0 the round ends by itself and shows the result with the words not answered.`,
    setup: async (p) => {
      await start(p);
      await keys(p, ["c", "c", "c"], 800);
      for (let i = 0; i < 260; i++, await p.sleep(1000)) {
        const s = Number(await p.js(`return document.querySelector("[role=timer]")?.textContent ?? 0;`));
        if (s <= 16) break;
      }
    },
    run: async () => {},
  },
  "rosco-equipos": {
    path: "/rosco",
    secs: 24,
    expect: `${ROSCO} Teams mode: Equipo 1's round ends (its last words are marked) and its result shows with a button for the turn of Equipo 2. It is pressed: Equipo 2 gets a wheel of its own with no letter marked, the full 180 seconds and other definitions.`,
    setup: async (p) => {
      await start(p, true);
      for (let i = 0; (await lettersLeft(p)) > 3; i++) {
        await p.key(i % 3 === 2 ? "i" : "c");
        await p.sleep(250);
      }
    },
    run: async (p) => {
      await p.sleep(800);
      for (let i = 0; i < 12; i++) {
        if (await p.js(`return [...document.querySelectorAll("button")].some((b) => /^Turno de/.test(b.textContent));`)) break;
        await p.key("c");
        p.note("right");
        await p.sleep(1200);
      }
      await p.sleep(5000);
      await p.press(/^Turno de/);
      p.note("team 2");
      await p.sleep(4000);
      await keys(p, ["c", "i"], 2000);
    },
  },
  "quien-pistas": {
    path: "/quien-soy",
    secs: 45,
    expect: `${QUIEN} Nobody answers: when a clue's time runs out the next clue appears by itself under it, and the points on offer go down by one. The answer is never shown meanwhile.`,
    run: async (p) => {
      await p.sleep(1000);
      await start(p);
    },
  },
  "quien-ver": {
    path: "/quien-soy",
    secs: 26,
    expect: `${QUIEN} The host presses «Ver respuesta»: the answer covers the screen and the clock stops; it is hidden again and the clues come back without the answer. After that «Incorrecta» lets the players keep guessing (nothing is revealed), another clue is asked for, and «Correcta» reveals the character and adds that clue's points (4 on clue 2) to the score.`,
    setup: (p) => start(p),
    run: async (p) => {
      await p.sleep(2500);
      await p.press(/^Ver respuesta/);
      p.note("peek");
      await p.sleep(3500);
      await p.key("v");
      p.note("hide");
      await p.sleep(3000);
      await p.press(/^Incorrecta/);
      p.note("wrong");
      await p.sleep(2500);
      await p.press(/^Otra pista/);
      p.note("next clue");
      await p.sleep(3500);
      await p.press(/^Correcta/);
      p.note("right");
    },
  },
  "quien-yalose": {
    path: "/quien-soy",
    secs: 28,
    expect: `${QUIEN} «¡Ya lo sé!» stops the clock without showing the answer; the host then shows it, and says it was right: the character is revealed, 5 points are added. With the next character the same is done but the answer was wrong: that ends the character with no points.`,
    setup: (p) => start(p),
    run: async (p) => {
      await p.sleep(2500);
      await p.press(/^¡Ya lo sé!/);
      p.note("ya lo sé");
      await p.sleep(3000);
      await p.key(" ");
      p.note("show");
      await p.sleep(3000);
      await p.press(/^Sí, correcta/);
      p.note("right");
      await p.sleep(4000);
      await p.press(/^Siguiente personaje/);
      p.note("next");
      await p.sleep(3500);
      await p.press(/^¡Ya lo sé!/);
      await p.sleep(1500);
      await p.key(" ");
      await p.sleep(2500);
      await p.press(/^No, incorrecta/);
      p.note("wrong");
    },
  },
  "quien-equipos": {
    path: "/quien-soy",
    secs: 26,
    expect: `${QUIEN} Teams mode, the last character of 8: Equipo 2 answers and is right: the points of clue 1 (5) go to Equipo 2. «Ver resultados» shows both teams with their points and the winner (Equipo 1 won 4 characters and Equipo 2 won 4, all on clue 1: a tie of 20 to 20).`,
    setup: async (p) => {
      await start(p, true);
      for (let i = 0; i < 7; i++) {
        await p.key(i % 2 ? "2" : "1");
        await p.sleep(400);
        await p.key(" ");
        await p.sleep(400);
        await p.key("c");
        await p.sleep(700);
        await p.key(" ");
        await p.sleep(900);
      }
    },
    run: async (p) => {
      await p.sleep(2500);
      await p.press(/^Responde Equipo 2/);
      p.note("team 2 answers");
      await p.sleep(2500);
      await p.key(" ");
      await p.sleep(3000);
      await p.press(/^Sí, correcta/);
      p.note("right");
      await p.sleep(5000);
      await p.press(/^Ver resultados/);
      p.note("results");
    },
  },
};
