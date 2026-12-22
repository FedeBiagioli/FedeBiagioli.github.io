'use strict';
const A = Astronomy, $ = id => document.getElementById(id), RAD = Math.PI / 180;
const cv = $('cielo'), cx = cv.getContext('2d');

const LUGARES = [
  ['Rosario', -32.95, -60.65, 'America/Argentina/Cordoba'],
  ['Buenos Aires', -34.61, -58.38, 'America/Argentina/Buenos_Aires'],
  ['Córdoba', -31.42, -64.18, 'America/Argentina/Cordoba'],
  ['Mendoza', -32.89, -68.84, 'America/Argentina/Mendoza'],
  ['Montevideo', -34.9, -56.19, 'America/Montevideo'],
  ['Santiago de Chile', -33.45, -70.67, 'America/Santiago'],
  ['Bogotá', 4.71, -74.07, 'America/Bogota'],
  ['Ciudad de México', 19.43, -99.13, 'America/Mexico_City'],
  ['Miami', 25.76, -80.19, 'America/New_York'],
  ['Madrid', 40.42, -3.7, 'Europe/Madrid']
];
const PLANETAS = [
  ['Mercury', 'Mercurio', '#c9bfae'], ['Venus', 'Venus', '#fff4d6'], ['Mars', 'Marte', '#ff8a5c'],
  ['Jupiter', 'Júpiter', '#ffe2b8'], ['Saturn', 'Saturno', '#e8d28a'], ['Uranus', 'Urano', '#9fe3e8'], ['Neptune', 'Neptuno', '#7fa0ff']
];
// Objetos de cielo profundo (RA en grados, Dec)
const PROFUNDO = {
  m45: ['Las Pléyades', 56.75, 24.12], m42: ['Nebulosa de Orión', 83.82, -5.39],
  lmc: ['Gran Nube de Magallanes', 80.89, -69.76], smc: ['Pequeña Nube de Magallanes', 13.19, -72.83],
  m31: ['Galaxia de Andrómeda', 10.68, 41.27], car: ['Nebulosa de Carina', 161.27, -59.87]
};

const vecJ = (ra, dec) => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
const ESTRELLAS = SKY.stars.map(s => ({ j: vecJ(s[0], s[1]), mag: s[2], bv: s[3], nombre: s[4] }));
const LINEAS = SKY.lines.map(c => c.l.map(s => s.map(p => vecJ(p[0], p[1]))));
const CONS = SKY.cons.map(c => ({ n: c.n, j: vecJ(c.p[0], c.p[1]) }));
const VIA = SKY.mw.map(p => ({ j: vecJ(p[0], p[1]), n: p[2] }));
const PROF = Object.entries(PROFUNDO).map(([id, o]) => ({ id, nombre: o[0], j: vecJ(o[1], o[2]) }));

const E = {
  lugar: LUGARES[0], t: new Date(), noche: null, obs: null,
  az: 0, alt: 35, fov: 100, w: 0, h: 0,
  capas: { lineas: true, nombres: true, via: true, suelo: true },
  paso: -1, paradas: [], auto: false, voz: false, play: false, vuelo: null, puntos: [], marca: null
};

/* ── Tiempo y zona horaria ───────────────────────── */
function partes(d, tz) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(d).forEach(x => p[x.type] = x.value);
  return p;
}
function aFecha(y, m, d, h, tz) {
  const obj = Date.UTC(y, m - 1, d, h);
  let t = obj;
  for (let i = 0; i < 2; i++) {
    const p = partes(new Date(t), tz);
    t += obj - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return new Date(t);
}
const hhmm = d => { const p = partes(d, E.lugar[3]); return p.hour + ':' + p.minute; };
const masMin = (d, m) => new Date(+d + m * 6e4);

/* ── Astronomía ──────────────────────────────────── */
let mat = null, matT = '';
function matriz(t) {
  const k = +t + '|' + E.obs.latitude + '|' + E.obs.longitude;
  if (k !== matT) { mat = A.Rotation_EQJ_HOR(A.MakeTime(t), E.obs).rot; matT = k; }
  return mat;
}
// J2000 → [Este, Norte, Cenit]
function aHor(j, m) {
  const n = m[0][0] * j[0] + m[1][0] * j[1] + m[2][0] * j[2];
  const o = m[0][1] * j[0] + m[1][1] * j[1] + m[2][1] * j[2];
  const z = m[0][2] * j[0] + m[1][2] * j[1] + m[2][2] * j[2];
  return [-o, n, z];
}
const altAz = v => ({ alt: Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD, az: (Math.atan2(v[0], v[1]) / RAD + 360) % 360 });
function cuerpoJ(nombre, t) {
  const q = A.Equator(nombre, t, E.obs, false, true);
  return vecJ(q.ra * 15, q.dec);
}
const posDe = (j, t) => altAz(aHor(j, A.Rotation_EQJ_HOR(A.MakeTime(t), E.obs).rot));
const RUMBOS = ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'];
const rumbo = az => RUMBOS[Math.round(az / 45) % 8];
const solAlt = t => posDe(cuerpoJ('Sun', t), t).alt;

function calcularNoche(fecha) {
  const [y, m, d] = fecha.split('-').map(Number), tz = E.lugar[3];
  const mediodia = aFecha(y, m, d, 12, tz);
  const busca = (dir, desde) => A.SearchRiseSet('Sun', E.obs, dir, desde, 1)?.date;
  const puesta = busca(-1, mediodia) || aFecha(y, m, d, 19, tz);
  const salida = busca(+1, puesta) || masMin(puesta, 600);
  const oscuro = A.SearchAltitude('Sun', E.obs, -1, puesta, 1, -12)?.date || masMin(puesta, 60);
  return { fecha, puesta, salida, oscuro, ini: masMin(puesta, -20), fin: masMin(salida, 15) };
}
function fechaDeHoy() {
  const p = partes(new Date(), E.lugar[3]);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (+p.hour < 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/* ── Recorrido ───────────────────────────────────── */
function armarRecorrido() {
  const N = E.noche, sur = E.obs.latitude < 0, ahora = new Date();
  const enCurso = ahora > N.puesta && ahora < N.salida;
  const inicio = new Date(Math.max(+N.oscuro, enCurso ? +ahora : 0));
  const horas = [];
  for (let t = +inicio; t < +N.salida - 40 * 6e4; t += 15 * 6e4) horas.push(new Date(t));
  if (!horas.length) horas.push(inicio);
  const mats = horas.map(t => A.Rotation_EQJ_HOR(A.MakeTime(t), E.obs).rot);
  const soles = horas.map(solAlt);

  const lista = [];
  // Primer momento de la noche en que el objeto está bien ubicado; si no, el mejor.
  function parada(o) {
    const min = o.min ?? 20;
    let el = -1, mejor = -1, mejorAlt = 5;
    for (let i = 0; i < horas.length; i++) {
      if (soles[i] > (o.sol ?? -10)) continue;
      const j = typeof o.j === 'function' ? o.j(horas[i]) : o.j;
      const alt = altAz(aHor(j, mats[i])).alt;
      if (alt >= min) { el = i; break; }
      if (alt > mejorAlt) { mejorAlt = alt; mejor = i; }
    }
    if (el < 0) el = mejor;
    if (el < 0) return;
    lista.push({ ...o, t: horas[el] });
  }

  const luna = A.Illumination('Moon', inicio), fase = A.MoonPhase(inicio);
  const pct = Math.round(luna.phase_fraction * 100);
  const nombreFase = fase < 12 || fase > 348 ? 'Luna nueva' : fase < 80 ? 'Luna creciente' : fase < 100 ? 'Cuarto creciente' : fase < 168 ? 'Gibosa creciente' :
    fase < 192 ? 'Luna llena' : fase < 260 ? 'Gibosa menguante' : fase < 280 ? 'Cuarto menguante' : 'Luna menguante';
  const llena = A.SearchMoonPhase(180, masMin(inicio, -1440), 40)?.date;
  const diasLlena = llena ? Math.round((llena - inicio) / 864e5) : 99;

  parada({
    titulo: nombreFase, fov: 40, min: 15, sol: -4, j: t => cuerpoJ('Moon', t),
    texto: `Está iluminada en un ${pct} %.` + (diasLlena >= 0 && diasLlena <= 4 ? ` La luna llena es el ${partes(llena, E.lugar[3]).day}/${partes(llena, E.lugar[3]).month}.` : '') +
      (pct > 70 ? ' Su brillo va a tapar las estrellas más débiles y la Vía Láctea: para cielo profundo conviene mirar lejos de ella, o esperar otra semana del mes.' :
        pct < 25 ? ' Con tan poca luz lunar, es una buena noche para buscar objetos tenues.' : ' Mirá el terminador, la línea entre luz y sombra: con binoculares ahí resaltan los cráteres.')
  });

  const notas = {
    Mercury: 'El planeta más cercano al Sol. Nunca se aleja mucho de él, así que solo aparece bajo y en el crepúsculo.',
    Venus: 'El punto más brillante del cielo después del Sol y la Luna. Brilla tanto porque está cubierto de nubes que reflejan mucha luz.',
    Mars: 'Se reconoce por su color anaranjado, que viene del óxido de hierro de su superficie. A simple vista parece una estrella que casi no titila.',
    Jupiter: 'Con binoculares bien apoyados podés ver hasta cuatro puntitos alineados: Ío, Europa, Ganímedes y Calisto, las lunas que observó Galileo.',
    Saturn: 'A simple vista es un punto amarillento y tranquilo. Para distinguir los anillos hace falta un telescopio pequeño.'
  };
  for (const [id, nombre] of PLANETAS.slice(0, 5)) {
    const mag = A.Illumination(id, inicio).mag;
    parada({ titulo: nombre, fov: 55, min: id === 'Mercury' ? 8 : 25, sol: id === 'Venus' || id === 'Mercury' ? -5 : -8, j: t => cuerpoJ(id, t), texto: notas[id] + ` Magnitud ${mag.toFixed(1).replace('.', ',')} (cuanto menor el número, más brilla).` });
  }

  const estrella = n => ESTRELLAS.find(s => s.nombre === n)?.j;
  const obj = id => PROF.find(p => p.id === id).j;
  parada({ titulo: 'Orión', fov: 55, min: 25, j: vecJ(84, -1),
    texto: 'Buscá tres estrellas en línea: las Tres Marías, el cinturón del cazador. A un lado está Rigel, azulada y muy caliente; al otro Betelgeuse, rojiza y más fría.' + (sur ? ' Desde el hemisferio sur Orión se ve “cabeza abajo”, con Rigel arriba.' : '') });
  parada({ titulo: 'Nebulosa de Orión', fov: 14, min: 30, sol: -12, j: obj('m42'),
    texto: (sur ? 'Encima' : 'Debajo') + ' del cinturón hay una manchita difusa. Es una nube de gas donde están naciendo estrellas, a unos 1.300 años luz. Con binoculares se nota enseguida.' });
  parada({ titulo: 'Sirio', fov: 60, min: 20, j: estrella('Sirio'),
    texto: 'La estrella más brillante del cielo nocturno. Está a solo 8,6 años luz. Cuando está baja destella en varios colores: es la atmósfera, no la estrella.' });
  parada({ titulo: 'Las Pléyades', fov: 22, min: 20, sol: -12, j: obj('m45'),
    texto: 'Un cúmulo de estrellas jóvenes en Tauro. A simple vista suelen distinguirse seis; con binoculares aparecen decenas. Cerca está Aldebarán, el ojo anaranjado del Toro.' });
  parada({ titulo: 'Canopus', fov: 70, min: 25, j: estrella('Canopus'),
    texto: 'La segunda estrella más brillante de la noche. Es una supergigante mucho más lejana que Sirio. Las sondas espaciales la usan como referencia para orientarse.' });
  parada({ titulo: 'Las Nubes de Magallanes', fov: 65, min: 18, sol: -12, j: obj('lmc'),
    texto: 'Parecen dos jirones de nube que no se mueven con el viento. Son galaxias satélite de la nuestra: la mayor está a unos 160.000 años luz. Necesitás un cielo oscuro, lejos de las luces de la ciudad.' });
  parada({ titulo: 'Achernar', fov: 70, min: 25, j: estrella('Achernar'),
    texto: 'El final del río Erídano. Gira tan rápido que está visiblemente achatada: es bastante más ancha en el ecuador que de polo a polo.' });
  parada({ titulo: 'Cruz del Sur', fov: 55, min: 15, j: vecJ(187, -60),
    texto: 'Prolongando su palo mayor unas cuatro veces y media llegás cerca del polo sur celeste; bajando desde ahí al horizonte, encontrás el sur. En diciembre pasa muy baja al anochecer y se levanta de madrugada.' });
  if (!sur) {
    parada({ titulo: 'Galaxia de Andrómeda', fov: 30, min: 25, sol: -12, j: obj('m31'),
      texto: 'Una mancha ovalada y tenue: es una galaxia entera, a unos 2,5 millones de años luz. Es de lo más lejano que se puede ver sin instrumentos.' });
    parada({ titulo: 'Estrella Polar', fov: 80, min: 4, j: estrella('Estrella Polar'),
      texto: 'Casi no se mueve en toda la noche porque el eje de la Tierra apunta muy cerca de ella. Su altura sobre el horizonte es, aproximadamente, tu latitud.' });
  }

  lista.sort((a, b) => a.t - b.t);

  const dia = +N.fecha.slice(8), mes = +N.fecha.slice(5, 7);
  let lluvia = '';
  if (mes === 12 && dia >= 17 && dia <= 26) lluvia = E.obs.latitude > 20
    ? ' Además están activas las Úrsidas (pico hacia el 22–23 de diciembre): una lluvia de meteoros modesta, que sale cerca de la Osa Menor.'
    : ' Por estas fechas están las Úrsidas, pero su origen está junto al polo norte celeste: desde tu latitud prácticamente no se ven.';
  const verano = mes === 12 && dia >= 20 && dia <= 24 ? (sur ? ' Recién pasó el solsticio: es una de las noches más cortas del año.' : ' Recién pasó el solsticio: es una de las noches más largas del año.') : '';

  E.paradas = [
    { titulo: 'Tu cielo de esta noche', t: inicio, fov: 150, az: sur ? 0 : 180, alt: 45,
      texto: `El Sol se pone a las ${hhmm(N.puesta)} y sale a las ${hhmm(N.salida)}.${verano} Vamos a recorrer ${lista.length} puntos en orden de horario; el reloj salta solo al mejor momento de cada uno.${lluvia}` },
    ...lista,
    { titulo: 'Ahora te toca mirar', t: inicio, fov: 205, az: sur ? 0 : 180, alt: 90,
      texto: 'Salí, apagá las luces que puedas y dale 15–20 minutos a tus ojos para adaptarse. Activá “Luz roja” para consultar el mapa sin perder esa adaptación. Arrastrá, hacé zoom y tocá cualquier objeto para saber qué es.' }
  ];
  E.paso = -1;
  $('lista').replaceChildren(...E.paradas.map((p, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.innerHTML = '<span></span><span></span>';
    b.children[0].textContent = p.titulo; b.children[1].textContent = i && i < E.paradas.length - 1 ? hhmm(p.t) : '';
    b.onclick = () => irA(i);
    li.append(b); return li;
  }));
  mostrarParada(0);
}

function mostrarParada(i) {
  const p = E.paradas[i];
  $('titulo').textContent = p.titulo;
  $('texto').textContent = p.texto;
  if (p.j) {
    const h = posDe(typeof p.j === 'function' ? p.j(p.t) : p.j, p.t);
    $('meta').textContent = `${hhmm(p.t)} h · mirá al ${rumbo(h.az)}, a ${Math.round(h.alt)}° de altura` + (h.alt < 15 ? ' (muy bajo: buscá un horizonte despejado)' : '');
  } else $('meta').textContent = `${E.lugar[0]} · ${E.noche.fecha.split('-').reverse().join('/')}`;
  $('paso').textContent = E.paso < 0 ? 'Recorrido guiado' : `Parada ${i + 1} de ${E.paradas.length}`;
  $('ant').disabled = E.paso <= 0;
  $('sig').textContent = E.paso < 0 ? 'Empezar →' : i === E.paradas.length - 1 ? 'Volver al inicio' : 'Siguiente →';
  [...$('lista').querySelectorAll('button')].forEach((b, k) => k === i && E.paso >= 0 ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
}

let relojAuto = 0;
function irA(i) {
  E.paso = i; const p = E.paradas[i];
  pausar(); ponerHora(p.t);
  let destino = { az: p.az, alt: p.alt, fov: p.fov };
  E.marca = null;
  if (p.j) {
    const j = typeof p.j === 'function' ? p.j(p.t) : p.j, h = altAz(aHor(j, matriz(p.t)));
    // Corre la mira para que el objeto no quede detrás del panel
    destino = { az: h.az, alt: h.alt, fov: p.fov, centrar: true };
    E.marca = j;
  }
  volar(destino);
  mostrarParada(i);
  $('cuerpo').scrollTop = 0;
  $('ficha').hidden = true;
  narrar(); programarAuto();
}
function programarAuto() {
  clearTimeout(relojAuto);
  if (!E.auto || E.voz) return;
  relojAuto = setTimeout(avanzar, Math.max(7000, $('texto').textContent.length * 60));
}
function avanzar() {
  if (E.paso >= E.paradas.length - 1) { E.auto = false; $('auto').setAttribute('aria-pressed', 'false'); return; }
  irA(E.paso + 1);
}
function narrar() {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  if (!E.voz || E.paso < 0) return;
  const u = new SpeechSynthesisUtterance($('titulo').textContent + '. ' + $('texto').textContent);
  u.lang = 'es-AR';
  u.onend = () => { if (E.auto) relojAuto = setTimeout(avanzar, 1500); };
  speechSynthesis.speak(u);
}

/* ── Cámara ──────────────────────────────────────── */
// Desplazamiento (px) del centro visual para esquivar el panel
function centro() {
  const plegado = $('panel').classList.contains('plegado');
  if (E.w > 720) return { x: E.w / 2 + (plegado ? 0 : 150), y: E.h / 2 };
  return { x: E.w / 2, y: plegado ? E.h / 2 : E.h * .3 };
}
function volar(d) {
  const az0 = E.az, alt0 = E.alt, f0 = E.fov, daz = ((d.az - az0 + 540) % 360) - 180;
  const dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 1600;
  E.vuelo = { t0: performance.now(), dur, f: k => { E.az = (az0 + daz * k + 360) % 360; E.alt = alt0 + (d.alt - alt0) * k; E.fov = f0 + (d.fov - f0) * k; } };
  pedir();
}

/* ── Dibujo ──────────────────────────────────────── */
let pend = false;
function pedir() { if (!pend) { pend = true; requestAnimationFrame(cuadro); } }
function cuadro(ahora) {
  pend = false;
  if (E.vuelo) {
    const k = Math.min(1, Math.max(0, (ahora - E.vuelo.t0) / E.vuelo.dur));
    E.vuelo.f(k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    if (k >= 1) E.vuelo = null; else pedir();
  }
  if (E.play) {
    let t = +E.t + Math.min(100, ahora - (E.ult || ahora)) * 600; // 1 s = 10 min
    if (t > +E.noche.fin) t = +E.noche.ini;
    E.ult = ahora; ponerHora(new Date(t)); pedir();
  }
  dibujar();
}

const mezcla = (a, b, k) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')';
const colorBV = bv => bv < 0 ? '#b6ccff' : bv < .3 ? '#d5e1ff' : bv < .6 ? '#f8f7ff' : bv < .85 ? '#fff0d8' : bv < 1.4 ? '#ffd7a3' : '#ffbd85';

function dibujar() {
  const { w, h } = E, m = matriz(E.t), c = centro();
  const a = E.alt * RAD, z = E.az * RAD;
  const f = [Math.cos(a) * Math.sin(z), Math.cos(a) * Math.cos(z), Math.sin(a)];
  const r = [Math.cos(z), -Math.sin(z), 0];
  const u = [-Math.sin(a) * Math.sin(z), -Math.sin(a) * Math.cos(z), Math.cos(a)];
  const S = Math.min(w, h) / (4 * Math.tan(E.fov * RAD / 4));
  const proy = v => {
    const d = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    if (d < -.6) return null;
    const k = 2 * S / (1 + d);
    return [c.x + (v[0] * r[0] + v[1] * r[1]) * k, c.y - (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) * k];
  };
  const visible = p => p && p[0] > -40 && p[0] < w + 40 && p[1] > -40 && p[1] < h + 40;
  const suelo = E.capas.suelo;

  const solJ = cuerpoJ('Sun', E.t), sol = altAz(aHor(solJ, m)).alt;
  const dia = Math.max(0, Math.min(1, (sol + 14) / 14));
  cx.fillStyle = mezcla([5, 8, 19], [78, 118, 178], dia * dia);
  cx.fillRect(0, 0, w, h);
  const limite = Math.min(5.5, 4.4 + Math.max(0, Math.log2(100 / E.fov))) - dia * 5.5;
  E.puntos = [];

  if (E.capas.via && dia < .4) {
    cx.fillStyle = '#8ea4dd';
    const tam = S * 2.6 * RAD * 2;
    for (const p of VIA) {
      const v = aHor(p.j, m), q = proy(v);
      if (!visible(q) || (suelo && v[2] < 0)) continue;
      cx.globalAlpha = .012 * p.n * (1 - dia * 2.5);
      for (const k of [1.7, 1]) { cx.beginPath(); cx.arc(q[0], q[1], tam * k / 2, 0, 7); cx.fill(); }
    }
    cx.globalAlpha = 1;
  }

  if (E.capas.lineas) {
    cx.strokeStyle = 'rgba(120,150,215,.32)'; cx.lineWidth = 1; cx.beginPath();
    for (const con of LINEAS) for (const s of con) {
      let prev = null;
      for (const j of s) {
        const q = proy(aHor(j, m));
        if (q && prev && (visible(q) || visible(prev))) { cx.moveTo(...prev); cx.lineTo(...q); }
        prev = q;
      }
    }
    cx.stroke();
  }

  for (const s of ESTRELLAS) {
    if (s.mag > limite) break;
    const v = aHor(s.j, m);
    if (suelo && v[2] < 0) continue;
    const q = proy(v);
    if (!visible(q)) continue;
    const rad = Math.max(.55, (5.8 - s.mag) * .52 * Math.min(1.5, Math.max(.85, Math.sqrt(80 / E.fov))));
    cx.fillStyle = colorBV(s.bv);
    if (s.mag < 1.8) { cx.globalAlpha = .16; cx.beginPath(); cx.arc(q[0], q[1], rad * 2.6, 0, 7); cx.fill(); }
    cx.globalAlpha = Math.min(1, .35 + (limite - s.mag) * .4);
    cx.beginPath(); cx.arc(q[0], q[1], rad, 0, 7); cx.fill();
    cx.globalAlpha = 1;
    E.puntos.push({ q, v, nombre: s.nombre || 'Estrella', tipo: 'Estrella', mag: s.mag });
  }

  const etiqueta = (txt, q, color, dy = -9, fuente = '12px Inter, sans-serif') => {
    cx.font = fuente; cx.textAlign = 'center'; cx.lineWidth = 3; cx.strokeStyle = 'rgba(5,8,19,.75)';
    cx.strokeText(txt, q[0], q[1] + dy); cx.fillStyle = color; cx.fillText(txt, q[0], q[1] + dy);
  };

  if (E.capas.nombres) {
    for (const k of CONS) {
      const v = aHor(k.j, m); if (suelo && v[2] < 0) continue;
      const q = proy(v); if (visible(q)) etiqueta(k.n.toUpperCase(), q, 'rgba(140,165,220,.6)', 0, '500 10px Inter, sans-serif');
    }
    for (const p of E.puntos) if (p.nombre !== 'Estrella' && (p.mag < 1.3 || E.fov < 70)) etiqueta(p.nombre, p.q, '#c3ccea');
  }

  for (const p of PROF) {
    const v = aHor(p.j, m); if (suelo && v[2] < 0) continue;
    const q = proy(v); if (!visible(q)) continue;
    cx.strokeStyle = 'rgba(120,220,200,.65)'; cx.lineWidth = 1; cx.setLineDash([3, 3]);
    cx.beginPath(); cx.arc(q[0], q[1], 8, 0, 7); cx.stroke(); cx.setLineDash([]);
    if (E.capas.nombres && E.fov < 120) etiqueta(p.nombre, q, '#8fd8c8', 20);
    E.puntos.push({ q, v, nombre: p.nombre, tipo: 'Cielo profundo' });
  }

  for (const [id, nombre, color] of PLANETAS) {
    const v = aHor(cuerpoJ(id, E.t), m); if (suelo && v[2] < 0) continue;
    const q = proy(v); if (!visible(q)) continue;
    const tenue = id === 'Uranus' || id === 'Neptune';
    cx.fillStyle = color; cx.globalAlpha = .2; cx.beginPath(); cx.arc(q[0], q[1], tenue ? 5 : 11, 0, 7); cx.fill();
    cx.globalAlpha = 1; cx.beginPath(); cx.arc(q[0], q[1], tenue ? 2 : 4.5, 0, 7); cx.fill();
    if (!tenue || E.fov < 70) etiqueta(nombre, q, color, -14, '600 12px Inter, sans-serif');
    E.puntos.push({ q, v, nombre, tipo: 'Planeta' });
  }

  // Luna con su fase, orientada hacia el Sol
  const lv = aHor(cuerpoJ('Moon', E.t), m), lq = proy(lv);
  if (visible(lq) && !(suelo && lv[2] < 0)) {
    const ilum = A.Illumination('Moon', E.t).phase_fraction;
    const rad = Math.max(9, S * .26 * RAD * 2);
    const sv = aHor(solJ, m), dot = lv[0] * sv[0] + lv[1] * sv[1] + lv[2] * sv[2];
    const hacia = lv.map((x, i) => x + (sv[i] - dot * x) * .02);
    const hq = proy(hacia) || [lq[0] + 1, lq[1]];
    cx.save(); cx.translate(...lq); cx.rotate(Math.atan2(hq[1] - lq[1], hq[0] - lq[0]));
    const halo = cx.createRadialGradient(0, 0, rad, 0, 0, rad * 4);
    halo.addColorStop(0, `rgba(235,235,215,${.25 * ilum})`); halo.addColorStop(1, 'rgba(235,235,215,0)');
    cx.fillStyle = halo; cx.beginPath(); cx.arc(0, 0, rad * 4, 0, 7); cx.fill();
    cx.fillStyle = '#2a3045'; cx.beginPath(); cx.arc(0, 0, rad, 0, 7); cx.fill();
    cx.fillStyle = '#f2efdc'; cx.beginPath(); cx.arc(0, 0, rad, -Math.PI / 2, Math.PI / 2);
    cx.ellipse(0, 0, rad * Math.abs(1 - 2 * ilum), rad, 0, Math.PI / 2, -Math.PI / 2, ilum < .5);
    cx.fill(); cx.restore();
    etiqueta('Luna', lq, '#f2efdc', -rad - 7, '600 12px Inter, sans-serif');
    E.puntos.push({ q: lq, v: lv, nombre: 'Luna', tipo: `Iluminada ${Math.round(ilum * 100)} %` });
  }

  if (suelo) {
    // En estereográfica el horizonte es un círculo exacto
    let aa = a; if (Math.abs(aa) < .003) aa = .003;
    const cy = c.y - 2 * S / Math.tan(aa), R = 2 * S / Math.abs(Math.sin(aa));
    cx.beginPath(); if (aa > 0) cx.rect(0, 0, w, h);
    cx.moveTo(c.x + R, cy); cx.arc(c.x, cy, R, 0, 2 * Math.PI);
    cx.fillStyle = mezcla([11, 16, 18], [45, 58, 45], dia); cx.globalAlpha = .96; cx.fill('evenodd'); cx.globalAlpha = 1;
    cx.beginPath(); cx.arc(c.x, cy, R, 0, 7); cx.strokeStyle = 'rgba(240,179,90,.4)'; cx.lineWidth = 1.5; cx.stroke();
  }
  [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SO', 225], ['O', 270], ['NO', 315]].forEach(([t, az]) => {
    const q = proy([Math.sin(az * RAD), Math.cos(az * RAD), 0]);
    if (visible(q)) etiqueta(t, q, '#f0b35a', t.length === 1 ? 18 : 16, t.length === 1 ? '600 15px Inter, sans-serif' : '11px Inter, sans-serif');
  });

  if (E.marca) {
    const q = proy(aHor(E.marca, m));
    if (q) { cx.strokeStyle = '#f0b35a'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(q[0], q[1], 26, 0, 7); cx.stroke(); }
  }
}

/* ── Controles ───────────────────────────────────── */
function ponerHora(t) {
  E.t = t; $('hora').textContent = hhmm(t);
  $('tiempo').value = Math.round((t - E.noche.ini) / (E.noche.fin - E.noche.ini) * 1000);
  pedir();
}
function pausar() { E.play = false; E.ult = 0; $('play').textContent = '▶'; }
function reiniciar(fecha) {
  E.obs = new A.Observer(E.lugar[1], E.lugar[2], 0);
  E.noche = calcularNoche(fecha || fechaDeHoy());
  $('fecha').value = E.noche.fecha;
  pausar(); E.marca = null; $('ficha').hidden = true; clearTimeout(relojAuto);
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  armarRecorrido();
  const p = E.paradas[0];
  ponerHora(p.t); volar({ az: p.az, alt: 30, fov: 130 });
}

LUGARES.forEach((l, i) => $('lugar').add(new Option(l[0], i)));
$('lugar').add(new Option('Otras coordenadas…', 'manual'));
function manual() {
  const lat = parseFloat($('lat').value), lon = parseFloat($('lon').value);
  if (!(Math.abs(lat) <= 89 && Math.abs(lon) <= 180)) return;
  // Zona horaria: la del dispositivo
  E.lugar = [`${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, lat, lon, Intl.DateTimeFormat().resolvedOptions().timeZone];
  reiniciar($('fecha').value);
}
$('lugar').onchange = e => {
  const man = e.target.value === 'manual';
  $('coords').hidden = !man;
  if (man) { $('lat').value = E.lugar[1]; $('lon').value = E.lugar[2]; return; }
  E.lugar = LUGARES[e.target.value];
  reiniciar($('fecha').value);
};
$('lat').onchange = $('lon').onchange = manual;
$('fecha').onchange = e => e.target.value && reiniciar(e.target.value);

$('tiempo').oninput = e => { pausar(); ponerHora(new Date(+E.noche.ini + e.target.value / 1000 * (E.noche.fin - E.noche.ini))); E.marca = null; };
$('play').onclick = () => { if (E.play) return pausar(); E.play = true; E.marca = null; $('play').textContent = '❚❚'; pedir(); };
$('ahora').onclick = () => { if (E.noche.fecha !== fechaDeHoy()) reiniciar(); pausar(); E.marca = null; ponerHora(new Date()); };

$('sig').onclick = () => irA(E.paso >= E.paradas.length - 1 ? 0 : E.paso + 1);
$('ant').onclick = () => irA(Math.max(0, E.paso - 1));
const conmutar = (b, v) => b.setAttribute('aria-pressed', v);
$('auto').onclick = e => {
  E.auto = !E.auto; conmutar(e.target, E.auto);
  if (!E.auto) return clearTimeout(relojAuto);
  irA(Math.max(0, E.paso));
};
if ('speechSynthesis' in window) {
  $('voz').hidden = false;
  $('voz').onclick = e => { E.voz = !E.voz; conmutar(e.target, E.voz); if (E.voz) irA(Math.max(0, E.paso)); else { speechSynthesis.cancel(); programarAuto(); } };
}
$('plegar').onclick = e => {
  const p = $('panel').classList.toggle('plegado');
  document.body.classList.toggle('plegado', p);
  e.target.textContent = p ? 'Mostrar' : 'Ocultar'; e.target.setAttribute('aria-expanded', !p); pedir();
};
document.querySelectorAll('[data-capa]').forEach(b => b.onclick = () => { const k = b.dataset.capa; E.capas[k] = !E.capas[k]; conmutar(b, E.capas[k]); pedir(); });
$('cupula').onclick = () => volar({ az: E.obs.latitude < 0 ? 0 : 180, alt: 90, fov: 205 });
$('rojo').onclick = e => conmutar(e.target, document.body.classList.toggle('rojo'));

function mover(dx, dy) {
  E.vuelo = null;
  const k = E.fov / Math.min(E.w, E.h);
  E.az = (E.az - dx * k / Math.max(.3, Math.cos(E.alt * RAD)) + 360) % 360;
  E.alt = Math.max(-20, Math.min(90, E.alt + dy * k));
  pedir();
}
const zoom = f => { E.vuelo = null; E.fov = Math.max(10, Math.min(210, E.fov * f)); pedir(); };
function tocar(x, y) {
  let mejor = null, d = 20;
  for (const p of E.puntos) { const k = Math.hypot(p.q[0] - x, p.q[1] - y); if (k < d || (mejor && k < 14 && p.tipo !== 'Estrella')) { mejor = p; d = Math.min(d, k); } }
  const fi = $('ficha');
  if (!mejor) { fi.hidden = true; return; }
  const h = altAz(mejor.v);
  fi.innerHTML = '<strong></strong><span></span>';
  fi.children[0].textContent = mejor.nombre;
  fi.children[1].textContent = `${mejor.tipo}${mejor.mag != null ? ' · magnitud ' + mejor.mag.toFixed(1).replace('.', ',') : ''} · al ${rumbo(h.az)}, ${Math.round(h.alt)}° de altura`;
  fi.hidden = false;
}
const dedos = new Map(); let recorrido = 0;
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 1) recorrido = 0; };
cv.onpointermove = e => {
  const p = dedos.get(e.pointerId); if (!p) return;
  const q = [e.clientX, e.clientY];
  if (dedos.size === 2) {
    const o = [...dedos].find(d => d[0] !== e.pointerId)[1];
    zoom(Math.hypot(p[0] - o[0], p[1] - o[1]) / Math.max(1, Math.hypot(q[0] - o[0], q[1] - o[1]))); recorrido = 99;
  } else { recorrido += Math.hypot(q[0] - p[0], q[1] - p[1]); mover(q[0] - p[0], q[1] - p[1]); }
  dedos.set(e.pointerId, q);
};
cv.onpointerup = e => { dedos.delete(e.pointerId); if (recorrido < 6) tocar(e.clientX, e.clientY); };
cv.onpointercancel = e => dedos.delete(e.pointerId);
cv.onwheel = e => { e.preventDefault(); zoom(Math.exp(e.deltaY * .0012)); };
addEventListener('keydown', e => {
  if (/INPUT|SELECT/.test(e.target.tagName)) return;
  const t = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
  if (t) { e.preventDefault(); mover(...t); }
  else if (e.key === '+') zoom(.85); else if (e.key === '-') zoom(1.18);
});
function medir() {
  const d = Math.min(2, devicePixelRatio || 1);
  E.w = innerWidth; E.h = innerHeight;
  cv.width = E.w * d; cv.height = E.h * d; cx.setTransform(d, 0, 0, d, 0, 0);
  pedir();
}
addEventListener('resize', medir);
medir();
reiniciar();
if (E.w <= 720) E.fov = 110;
document.fonts?.ready.then(pedir);
