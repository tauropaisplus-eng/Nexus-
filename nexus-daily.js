// NEXUS Daily v11 - 24 de noviembre de 2026 (empezo como v3 el 24 de octubre)
// Idea: Gabriel. Programacion: Claude.
// Dos secciones, mitad y mitad: Baja vision (para Gabriel) e IA (para Claude).
// Cambios v3: todas las notas con link, de Poen y CAO solo ateneos de retina,
// mas fuentes de IA.
// 9 nov 2026: la corrida programada no repite si ya hay edicion del dia; afuera notas de hechos viejos.
// Cambios v4 (2 nov 2026): no repite notas de dias anteriores (historial),
// sin frases de relleno, links al pie para que el texto quede limpio.
// 3 nov 2026: ventanas de tiempo mas largas en baja vision (30-45 dias); el historial evita repetir.
// Cambios v5 (7 nov 2026, aprobados por Gabriel):
//  - Se saca el "mitad y mitad": cada seccion lleva lo que haya, sin recortar la otra.
//  - Resumenes de verdad: el script entra a cada nota y le pasa al modelo el texto,
//    no solo el titulo. Los links de Google News se traducen al link real del medio.
//  - Filtro firme: afuera todo lo que sea de ceguera o para personas ciegas.
// Cambios v6 (8 nov 2026, aprobados por Gabriel):
//  - Google cambio la forma de traducir sus links (error 400) y nunca se llegaba al texto.
//    Las busquedas de noticias pasan a Bing News, que trae el link real del medio.
//    Si Bing no responde, se usa Google News de respaldo.
//  - Historial de titulos: el modelo recibe lo ya publicado y no repite la misma noticia
// Cambios v7 (13 nov 2026, autorizados por Gabriel):
//  - Baja vision: busquedas en ingles (degeneracion macular, atrofia geografica,
//    terapia genica, ayudas para baja vision); el modelo las traduce. En espanol sale poco.
//  - Filtro de ceguera tambien en ingles (blind, guide dog, braille...).
//  - IA: las notas de Google News cuyo link real no se puede sacar se descartan
//    (salian con links larguisimos y sin texto). En baja vision se conservan.
//  - El mismo anuncio no sale dos veces en la misma edicion aunque lo traigan dos medios.
// Cambios v9 (14 nov 2026, autorizados por Gabriel):
//  - Links de Google News que no se pueden traducir: se busca la misma nota en Bing por el titulo.
//    Si tampoco aparece, la nota se descarta en las DOS secciones (antes en baja vision quedaba
//    con el link de Google ilegible).
//  - Hechos viejos: regla mas firme con fecha (IA: mas de 10 dias afuera; baja vision: mas de 30).
// Cambios v8 (13 nov 2026, idea de Gabriel, autorizada por el):
//  - Los lunes se suma el apartado "Estudios en marcha": ensayos clinicos de retina y
//    baja vision registrados en ClinicalTrials.gov que empezaron o avanzaron en la semana.
//    Cada uno en una linea: para que es, fase, quien lo hace y donde. No repite un estudio
//    salvo que cambie de estado. Para probarlo a mano: workflow_dispatch con "estudios_prueba".
//    aunque venga de otro medio. Mas busquedas de baja vision.
// Cambios v10 (19 nov 2026, autorizados por Gabriel):
//  - Resumenes completos: nada de frases cortadas con "..." y se limpia el "(…" antes de la fuente.
//  - Afuera la amaurosis congenita de Leber y otras enfermedades de perdida total desde el nacimiento.
//  - Estudios: el mismo medicamento del mismo laboratorio sale una sola vez aunque haya dos ensayos.
//  - Horario: corridas de respaldo por si GitHub atrasa o se saltea la programada.
// Cambios v11 (24 nov 2026, autorizados por Gabriel):
//  - Baja vision: afuera eventos presenciales (foros, jornadas, congresos) fuera de Argentina.
//  - Estudios: el mismo medicamento sale una sola vez por lunes, aunque sea para otra enfermedad
//    o lo registre otro laboratorio (antes se comparaba tambien el laboratorio).
//  - Fuentes: afuera blogs personales y plataformas de autopublicacion (note.com, Medium, Substack...).
//  - El resumen no puede cambiar nombres propios ni tecnicos (salio "Java4Shell").
//  - v12: los estudios muestran el codigo NCT y el protocolo del laboratorio (ej. MK-8748-004),
//    tambien en la version de Gaston.
//  - Version corta para Gaston (medico de retina): nexus-daily-output/gaston.txt, solo baja vision
//    y estudios, texto plano de menos de 1900 caracteres para pegar en Instagram.
// Cambios v13 (14 dic 2026, autorizados por Gabriel):
//  - Gaston: si no hay notas pero si estudios (lunes), igual le llegan los estudios.
//  - Se borran las autocorrecciones del modelo ("OLX... perdon, el farmaco").
// Cambios v14 (22 dic 2026, autorizados por Gabriel):
//  - Baja vision: afuera notas de sordera y lengua de senas (salio ELDES solo porque los
//    fundadores tienen baja vision). Lo que cuenta es para quien es el producto, no quien lo hizo.

const https = require('https');
const fs = require('fs');
const path = require('path');

const MODELO = 'claude-sonnet-5-5';
const CARPETA = 'nexus-daily-output';

// Cuantas notas como maximo se toman de cada fuente antes de mandarlas al modelo
const MAX_POR_FUENTE = 5;

// Historial de links ya publicados, para no repetir notas de dias anteriores
const HISTORIAL = path.join(CARPETA, 'historial-links.txt');
const DIAS_HISTORIAL = 45;
// v6: tambien se guardan los titulos publicados, para que el modelo no repita
// la misma noticia aunque llegue desde otro medio o con otro link
const HISTORIAL_TITULOS = path.join(CARPETA, 'historial-titulos.txt');

function leerTitulos() {
  if (!fs.existsSync(HISTORIAL_TITULOS)) return [];
  const limite = new Date(Date.now() - DIAS_HISTORIAL * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return fs.readFileSync(HISTORIAL_TITULOS, 'utf8').split('\n')
    .map((l) => l.split('\t'))
    .filter(([fecha, titulo]) => fecha && titulo && fecha >= limite);
}

// Busqueda de Google News en espanol (Argentina)
function googleNews(consulta) {
  return 'https://news.google.com/rss/search?q=' + encodeURIComponent(consulta) +
    '&hl=es-419&gl=AR&ceid=AR:es-419';
}

// v6 (8 nov 2026): busqueda de noticias por Bing News. A diferencia de Google News,
// cada noticia trae adentro el link real del medio, asi el script puede entrar y leer el texto.
// Si Bing no responde, se usa Google News como respaldo (url2).
function noticias(consulta) {
  return {
    url: 'https://www.bing.com/news/search?q=' + encodeURIComponent(consulta) +
      '&format=rss&setlang=es&mkt=es-AR&count=30',
    url2: googleNews(consulta)
  };
}

// v7: lo mismo pero en ingles (Estados Unidos), donde se publica mucho mas sobre retina
function noticiasEn(consulta) {
  return {
    url: 'https://www.bing.com/news/search?q=' + encodeURIComponent(consulta) +
      '&format=rss&setlang=en&mkt=en-US&count=30',
    url2: 'https://news.google.com/rss/search?q=' + encodeURIComponent(consulta) + '&hl=en-US&gl=US&ceid=US:en'
  };
}

// Los links de Bing pasan por apiclick.aspx?...&url=<link real>: se saca el link real
function linkRealBing(link) {
  try {
    const u = new URL(link);
    if (!/bing\.com$/.test(u.hostname)) return link;
    const real = u.searchParams.get('url');
    return real && /^https?:\/\//.test(real) ? real : link;
  } catch (e) {
    return link;
  }
}

// Canal de YouTube por RSS
function youtube(idCanal) {
  return 'https://www.youtube.com/feeds/videos.xml?channel_id=' + idCanal;
}

// Gabriel pidio que no entre nada de ceguera ni de cosas para personas ciegas.
function esDeCeguera(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // v10: enfermedades de perdida total de vision (amaurosis congenita de Leber, etc.)
  if (/amaurosis|\bleber\b|\blca\d*\b|\brdh12\b|\bcep290\b|\brpe65\b/.test(t)) return true;
  if (/\bciegos?\b|\bciegas?\b|\binvidentes?\b|ceguera total|baston|perros? (guia|de asistencia)|braille|lectores? de pantalla|audiodescrip/.test(t)) return true;
  // v7: lo mismo en ingles
  if (/\bthe blind\b|\bblind (people|person|users?|man|woman|community|athletes?)\b|totally blind|guide dogs?|white canes?|\bcanes?\b|braille|screen readers?|audio description/.test(t)) return true;
  // "ceguera"/"blindness" sola: afuera, salvo que sea un tratamiento de retina (eso a Gabriel le sirve)
  return /ceguera|blindness|\bblind\b/.test(t) && !(esDeRetina(t) || /tratamiento|terapia|ensayo|implante|farmaco|cirugia|vacuna|inyeccion|treatment|therapy|trial|implant|drug|surgery|injection|fda/.test(t));
}

// v14: sordera y lengua de senas no van en baja vision, salvo que la nota sea de retina (ej. sindrome de Usher)
function esDeSordera(texto) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(lengua|lenguaje|idioma|interpretes?) de (signos|senas)|\bsord[oa]s?\b|\bsordera\b|hipoacusi|audifonos? medic|implantes? coclear|sign language|\bdeaf(ness)?\b|hearing (loss|aids?|impair)|cochlear/.test(t) && !esDeRetina(t);
}

// Para el texto completo de la nota: si habla de personas ciegas y no menciona baja vision, afuera
function cuerpoEsParaCiegos(cuerpo) {
  const t = String(cuerpo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ciegos = (t.match(/\bciegos?\b|\bciegas?\b|invidente|ceguera total|braille|baston|blind (people|person|users?)|the blind\b|guide dog|white cane/g) || []).length;
  return ciegos >= 2 && !/baja vision|resto visual|vision reducida|low vision|partial sight/.test(t);
}

// ---------------- FUENTES ----------------
// tipo 'rss' = feed RSS/Atom. tipo 'html' = se leen los titulares de la pagina.
// dias = antiguedad maxima de las notas que se toman.
// filtro = si esta, solo entran las notas cuyo titulo pase el filtro.

// Solo videos de retina (Gabriel lo pidio: de Poen y CAO, nada de glaucoma ni otros temas)
function esDeRetina(titulo) {
  const t = titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return /retin|macul|dmae|amd\b|vitre|coroid|desprendimiento|detachment|stargardt|edema macular|geographic atrophy/.test(t);
}

const FUENTES_VISION = [
  { nombre: 'InfoTecnoVision', tipo: 'rss', url: 'https://www.infotecnovision.com/feed/', dias: 30 },
  { nombre: 'Accion Vision Espana', tipo: 'rss', url: 'https://www.esvision.es/feed/', dias: 30 },
  { nombre: 'Laboratorios Poen (YouTube)', tipo: 'rss', url: youtube('UCOO7zNDulJgmhCHn3S43nMQ'), dias: 45, filtro: esDeRetina },
  { nombre: 'Consejo Argentino de Oftalmologia (YouTube)', tipo: 'rss', url: youtube('UCa063M8BXgWL2SHwy-piXew'), dias: 45, filtro: esDeRetina },
  { nombre: 'Canal Retina (podcast)', tipo: 'rss', url: 'https://feeds.ivoox.com/feed_fg_f1705245_filtro_1.xml', dias: 30 },
  { nombre: 'Noticias: degeneracion macular', tipo: 'rss', ...noticias('degeneración macular tratamiento'), dias: 30 },
  { nombre: 'Noticias: optogenetica', tipo: 'rss', ...noticias('optogenética retina'), dias: 30 },
  { nombre: 'Noticias: implante PRIMA', tipo: 'rss', ...noticias('implante PRIMA retina'), dias: 30 },
  { nombre: 'Noticias: tecnologia baja vision', tipo: 'rss', ...noticias('"baja visión" tecnología'), dias: 30 },
  // v6: mas busquedas para que haya menos dias sin novedades
  { nombre: 'Noticias: terapia genica retina', tipo: 'rss', ...noticias('terapia génica retina'), dias: 30 },
  { nombre: 'Noticias: atrofia geografica', tipo: 'rss', ...noticias('atrofia geográfica tratamiento'), dias: 30 },
  { nombre: 'Noticias: Stargardt', tipo: 'rss', ...noticias('Stargardt tratamiento'), dias: 30 },
  { nombre: 'Noticias: gafas para baja vision', tipo: 'rss', ...noticias('gafas inteligentes "baja visión"'), dias: 30 },
  // v7: busquedas en ingles (el modelo traduce)
  { nombre: 'News (EN): macular degeneration', tipo: 'rss', ...noticiasEn('macular degeneration treatment'), dias: 14 },
  { nombre: 'News (EN): geographic atrophy', tipo: 'rss', ...noticiasEn('"geographic atrophy"'), dias: 21 },
  { nombre: 'News (EN): retinal gene therapy', tipo: 'rss', ...noticiasEn('retinal gene therapy OR "retinitis pigmentosa" treatment'), dias: 21 },
  { nombre: 'News (EN): low vision devices', tipo: 'rss', ...noticiasEn('"low vision" glasses OR device OR magnifier'), dias: 21 },
  { nombre: 'News (EN): Stargardt', tipo: 'rss', ...noticiasEn('Stargardt disease'), dias: 30 }
];

const FUENTES_IA = [
  { nombre: 'Noticias: Anthropic', tipo: 'rss', ...noticias('Anthropic Claude'), dias: 3 },
  { nombre: 'Noticias: IA y accesibilidad visual', tipo: 'rss', ...noticias('inteligencia artificial "baja visión" OR "discapacidad visual"'), dias: 21 },
  { nombre: 'Noticias: IA en oftalmologia', tipo: 'rss', ...noticias('inteligencia artificial oftalmología retina'), dias: 21 },
  { nombre: 'OpenAI', tipo: 'rss', url: 'https://openai.com/news/rss.xml', dias: 3 },
  { nombre: 'Google DeepMind', tipo: 'rss', url: 'https://deepmind.google/blog/rss.xml', dias: 5 },
  { nombre: 'Xataka', tipo: 'rss', url: 'https://www.xataka.com/feedburner.xml', dias: 2 },
  { nombre: 'Hugging Face Blog', tipo: 'rss', url: 'https://huggingface.co/blog/feed.xml', dias: 3 },
  { nombre: 'Inteligencia Argentina', tipo: 'html', url: 'https://inteligenciaargentina.ar/' },
  { nombre: 'Infobae Tecno', tipo: 'html', url: 'https://www.infobae.com/tecno/' }
];

// ---------------- DESCARGA ----------------

function fetchUrl(url, redirecciones = 0, post = null) {
  return new Promise((resolve) => {
    const opciones = {
      method: post ? 'POST' : 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-AR,es;q=0.9'
      },
      timeout: 15000
    };
    if (post) {
      opciones.headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
      opciones.headers['Content-Length'] = Buffer.byteLength(post);
    }
    const req = https.request(url, opciones, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirecciones < 5) {
        res.resume();
        const siguiente = new URL(res.headers.location, url).toString();
        return resolve(fetchUrl(siguiente, redirecciones + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        console.warn(`Aviso: ${url} respondio ${res.statusCode}`);
        return resolve('');
      }
      res.setEncoding('utf8');
      let datos = '';
      res.on('data', (pedazo) => (datos += pedazo));
      res.on('end', () => resolve(datos));
    });
    req.on('timeout', () => req.destroy(new Error('tiempo agotado')));
    req.on('error', (e) => {
      console.warn(`Aviso: no se pudo leer ${url}: ${e.message}`);
      resolve('');
    });
    if (post) req.write(post);
    req.end();
  });
}

// ---------------- TEXTO DE CADA NOTA (v5) ----------------

// Los links de Google News no llevan directo a la nota: hay que pedirle a Google el link real.
// Si algo falla, se devuelve '' y la nota sigue con el link de Google y sin texto.
async function linkRealGoogleNews(link) {
  try {
    const m = link.match(/news\.google\.com\/(?:rss\/)?articles\/([^?\/]+)/);
    if (!m) return '';
    const id = m[1];
    const pagina = await fetchUrl('https://news.google.com/rss/articles/' + id);
    const firma = (pagina.match(/data-n-a-sg="([^"]+)"/) || [])[1];
    const hora = (pagina.match(/data-n-a-ts="([^"]+)"/) || [])[1];
    if (!firma || !hora) return '';
    const pedido = JSON.stringify(['garturlreq', [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1], 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0], id, Number(hora), firma]);
    const cuerpo = 'f.req=' + encodeURIComponent(JSON.stringify([[['Fpe8Ab', pedido, null, 'generic']]]));
    const resp = await fetchUrl('https://news.google.com/_/DotsSplashUi/data/batchexecute', 0, cuerpo);
    const parte = resp.split('\n\n')[1];
    if (!parte) return '';
    const real = JSON.parse(JSON.parse(parte)[0][2])[1];
    return /^https?:\/\//.test(real) ? real : '';
  } catch (e) {
    return '';
  }
}

// v9 (14 nov 2026): busca en Bing News la misma nota por su titulo y devuelve el link real del medio.
// Solo acepta el resultado si el titulo coincide bastante (para no traer otra nota).
async function rescatarPorBing(titulo) {
  try {
    const limpio = String(titulo || '').replace(/\s+-\s+[^-]+$/, '').trim();
    if (limpio.length < 15) return '';
    const xml = await fetchUrl('https://www.bing.com/news/search?q=' + encodeURIComponent('"' + limpio.slice(0, 90) + '"') + '&format=rss&count=10');
    const palabras = (t) => new Set(t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{4,}/g) || []);
    const buscadas = palabras(limpio);
    for (const item of xml.split(/<item[\s>]/i).slice(1)) {
      const t = limpiar((item.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const l = limpiar((item.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
      if (!t || !l) continue;
      const encontradas = palabras(t);
      let comunes = 0;
      for (const w of buscadas) if (encontradas.has(w)) comunes++;
      if (buscadas.size && comunes / buscadas.size >= 0.6) {
        const real = linkRealBing(l);
        if (/^https?:\/\//.test(real) && !/bing\.com|news\.google\.com/.test(real)) return real;
      }
    }
  } catch (e) { /* sin rescate */ }
  return '';
}

// Saca el texto principal de una pagina: la descripcion y los primeros parrafos
function textoDeLaPagina(html) {
  if (!html) return '';
  const meta = (html.match(/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]*)"/i) || [])[1] || '';
  let zona = (html.match(/<article[\s\S]*?<\/article>/i) || [html])[0];
  zona = zona.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, ' ');
  const parrafos = [...zona.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((p) => limpiar(p[1]))
    .filter((p) => p.length > 60 && !/cookie|suscrib|newsletter|todos los derechos/i.test(p));
  let texto = limpiar(meta);
  for (const p of parrafos) {
    if (texto.length > 1500) break;
    if (!texto.includes(p.slice(0, 50))) texto += (texto ? ' ' : '') + p;
  }
  return texto.slice(0, 1500);
}

// Entra a cada nota (de a 6 a la vez) y le agrega el texto; traduce los links de Google News
async function completarNotas(notas) {
  let i = 0;
  async function trabajador() {
    while (i < notas.length) {
      const n = notas[i++];
      if (!n.link || /youtube\.com|ivoox\.com/.test(n.link)) continue; // videos y podcast ya traen descripcion
      if (/news\.google\.com/.test(n.link)) {
        let real = await linkRealGoogleNews(n.link);
        // v9: si Google no da el link real, se busca la misma nota en Bing por el titulo
        if (!real) real = await rescatarPorBing(n.titulo);
        if (real) { n.linkGoogle = n.link; n.link = real; }
        else continue;
      }
      n.cuerpo = textoDeLaPagina(await fetchUrl(n.link));
    }
  }
  await Promise.all(Array.from({ length: 6 }, trabajador));
}

// ---------------- LIMPIEZA Y LECTURA ----------------

function limpiar(texto) {
  return String(texto || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;|&#8217;|&#8216;/g, "'")
    .replace(/&#8230;/g, '...')
    .replace(/&#8220;|&#8221;|&#171;|&#187;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function etiqueta(bloque, nombre) {
  const m = bloque.match(new RegExp(`<${nombre}[^>]*>([\\s\\S]*?)<\\/${nombre}>`, 'i'));
  return m ? m[1] : '';
}

// Lee RSS (<item>) y Atom (<entry>, como YouTube)
function extraerFeed(xml, dias, filtro) {
  const limite = Date.now() - dias * 24 * 60 * 60 * 1000;
  const bloques = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ||
                  xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const notas = [];
  for (const b of bloques) {
    const titulo = limpiar(etiqueta(b, 'title'));
    const fechaTxt = etiqueta(b, 'pubDate') || etiqueta(b, 'published') || etiqueta(b, 'updated');
    const fecha = Date.parse(limpiar(fechaTxt));
    if (!titulo || isNaN(fecha) || fecha < limite) continue;
    if (filtro && !filtro(titulo)) continue;

    let link = limpiar(etiqueta(b, 'link'));
    if (!link) {
      const m = b.match(/<link[^>]*href="([^"]+)"/i);
      link = m ? m[1] : '';
    }
    // Los links de Google News son largos pero funcionan: al tocarlos llevan a la nota.
    // Al modelo no se le pasa el link real sino un codigo corto (L1, L2...) que despues se reemplaza.
    if (!/^https?:\/\//.test(link)) link = '';
    link = linkRealBing(link);
    // Bing trae el nombre del medio aparte: se lo agrega al titulo como hace Google News
    const medio = limpiar(etiqueta(b, 'News:Source'));
    const tituloFinal = medio && !titulo.includes(medio) ? `${titulo} - ${medio}` : titulo;

    let resumen = limpiar(etiqueta(b, 'description') || etiqueta(b, 'media:description') || etiqueta(b, 'summary'));
    resumen = resumen.replace(/La entrada .*$/, '').replace(/Continuar leyendo.*$/, '').trim();
    if (resumen.startsWith(titulo)) resumen = '';
    if (resumen.length > 600) resumen = resumen.slice(0, 600) + '...';

    notas.push({ titulo: tituloFinal, link, resumen, fecha: new Date(fecha).toISOString().slice(0, 10) });
    if (notas.length >= MAX_POR_FUENTE) break;
  }
  return notas;
}

// Busca el link de un titular: adentro del h1-h4, o en el <a> que lo envuelve
function linkDelTitular(html, inicio, contenido, base) {
  let m = contenido.match(/<a[^>]*href="([^"#]+)"/i);
  if (!m) {
    const antes = html.slice(Math.max(0, inicio - 400), inicio);
    const abiertos = [...antes.matchAll(/<a[^>]*href="([^"#]+)"[^>]*>/gi)];
    const ultimo = abiertos[abiertos.length - 1];
    // Solo sirve si ese <a> no se cerro antes del titular
    if (ultimo && !antes.slice(ultimo.index).includes('</a>')) m = ultimo;
  }
  if (!m) return '';
  try {
    return new URL(m[1].replace(/&amp;/g, '&'), base).toString();
  } catch (e) {
    return '';
  }
}

// Titulares (h1 a h4) de una pagina HTML
function extraerHtml(html, base) {
  const vistos = new Set();
  const notas = [];
  const regex = /<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi;
  let m;
  while ((m = regex.exec(html)) !== null) {
    const t = limpiar(m[1]);
    if (t.length < 25 || t.length > 200 || vistos.has(t)) continue;
    vistos.add(t);
    notas.push({ titulo: t, link: linkDelTitular(html, m.index, m[1], base), resumen: '', fecha: '' });
    if (notas.length >= MAX_POR_FUENTE) break;
  }
  return notas;
}

// Lee todas las fuentes de una seccion y arma el texto para el modelo
// Link real -> link de Google News, para anotar los dos en el historial
const originales = {};

// v11: plataformas donde cualquiera publica; no sirven como fuente de una noticia
function esBlogPersonal(link) {
  return /\/\/([^/]*\.)?(note\.com|medium\.com|substack\.com|blogspot\.com|wordpress\.com|tumblr\.com|linkedin\.com\/pulse|quora\.com|reddit\.com|livedoor\.blog|hatenablog\.com|ameblo\.jp)/i.test(link);
}

async function leerSeccion(fuentes, yaVistos, links, publicados, descartarGoogle = false, sinSordera = false) {
  let texto = '';
  let conDatos = 0;
  for (const f of fuentes) {
    let crudo = await fetchUrl(f.url);
    // Si Bing no trae nada, respaldo con Google News
    if (f.url2 && !/<item[\s>]/i.test(crudo)) {
      console.log(`${f.nombre}: Bing sin respuesta, uso Google News`);
      crudo = await fetchUrl(f.url2);
    }
    // Con filtro se leen mas entradas del feed, porque muchas se descartan
    let notas = (f.tipo === 'html' ? extraerHtml(crudo, f.url) : extraerFeed(crudo, f.dias || 7, f.filtro))
      .filter((n) => {
        if (n.link && publicados.has(n.link)) return false;
        if (esDeCeguera(n.titulo) || esDeCeguera(n.resumen)) return false;
        if (sinSordera && esDeSordera(n.titulo)) return false;
        const clave = n.titulo.toLowerCase().slice(0, 60);
        if (yaVistos.has(clave)) return false;
        yaVistos.add(clave);
        return true;
      });
    await completarNotas(notas);
    notas = notas.filter((n) => !(n.link && publicados.has(n.link)) && !cuerpoEsParaCiegos(n.cuerpo));
    // v7: afuera las notas de Google News sin link real (sin texto y con link ilegible).
    // v9: ahora en las dos secciones (antes en baja vision se conservaban), despues de intentar el rescate por Bing.
    notas = notas.filter((n) => !/news\.google\.com/.test(n.link || ''));
    // v11: afuera blogs personales y plataformas de autopublicacion (no son medios serios)
    notas = notas.filter((n) => !esBlogPersonal(n.link || ''));
    const conTexto = notas.filter((n) => n.cuerpo).length;
    console.log(`${f.nombre}: ${notas.length} notas (${conTexto} con texto completo)`);
    if (process.env.DIAGNOSTICO) {
      const todas = f.tipo === 'html' ? extraerHtml(crudo, f.url) : extraerFeed(crudo, 60);
      console.log(`   [diag] bytes=${crudo.length}, ultimos 60 dias sin filtro=${todas.length}`);
      for (const n of todas.slice(0, 5)) {
        const marca = publicados.has(n.link) ? 'YA PUBLICADA' : (f.filtro && !f.filtro(n.titulo) ? 'NO PASA FILTRO' : '');
        console.log(`   [diag] ${n.fecha} ${n.titulo.slice(0, 100)} ${marca}`);
      }
    }
    if (notas.length === 0) continue;
    conDatos++;
    texto += `Fuente: ${f.nombre}\n` + notas.map((n) => {
      let linea = `- ${n.titulo}`;
      if (n.fecha) linea += ` [${n.fecha}]`;
      if (n.resumen) linea += ` — ${n.resumen}`;
      if (n.cuerpo) linea += `\n  Texto de la nota: ${n.cuerpo}`;
      if (n.link) {
        links.push(n.link);
        if (n.linkGoogle) originales[n.link] = n.linkGoogle;
        linea += ` (link: L${links.length})`;
      }
      return linea;
    }).join('\n') + '\n\n';
  }
  return { texto, conDatos };
}

// ---------------- API DE ANTHROPIC ----------------

function llamarClaude(prompt) {
  return new Promise((resolve, reject) => {
    const cuerpo = JSON.stringify({
      model: MODELO,
      max_tokens: 16000,
      messages: [{ role: 'user', content: prompt }]
    });

    const req = https.request({
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(cuerpo)
      }
    }, (res) => {
      // utf8 evita que se rompan emojis y acentos cuando llegan cortados entre pedazos
      res.setEncoding('utf8');
      let datos = '';
      res.on('data', (pedazo) => (datos += pedazo));
      res.on('end', () => {
        try {
          const json = JSON.parse(datos);
          if (res.statusCode !== 200 || json.error) {
            return reject(new Error(`API ${res.statusCode}: ${json.error ? json.error.message : datos}`));
          }
          let texto = (json.content || []).map((b) => b.text || '').join('');
          if (json.stop_reason === 'max_tokens') {
            console.warn('Aviso: la respuesta se corto por el limite de max_tokens');
            texto += '\n\n_(Aviso: el informe de hoy salio incompleto, se corto la respuesta.)_';
          }
          if (!texto.trim()) return reject(new Error('La API devolvio una respuesta vacia'));
          resolve(texto);
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.write(cuerpo);
    req.end();
  });
}

// ---------------- PRINCIPAL ----------------

function fechaBuenosAires() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
}

// Lee el historial: un link por linea, con la fecha adelante ("2026-11-02<TAB>https://...")
function leerHistorial() {
  const lineas = fs.existsSync(HISTORIAL) ? fs.readFileSync(HISTORIAL, 'utf8').split('\n') : [];
  const limite = new Date(Date.now() - DIAS_HISTORIAL * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const entradas = lineas
    .map((l) => l.split('\t'))
    .filter(([fecha, link]) => fecha && link && fecha >= limite);
  // La primera vez no hay historial: se toman los links del informe anterior
  const anterior = path.join(CARPETA, 'latest.md');
  if (entradas.length === 0 && fs.existsSync(anterior)) {
    const viejo = fs.readFileSync(anterior, 'utf8');
    const fecha = (viejo.match(/NEXUS Daily - (\d{4}-\d{2}-\d{2})/) || [])[1] || limite;
    for (const m of viejo.matchAll(/https?:\/\/[^\s)]+/g)) entradas.push([fecha, m[0]]);
  }
  return entradas;
}

function guardarHistorial(entradas) {
  fs.writeFileSync(HISTORIAL, entradas.map(([f, l]) => `${f}\t${l}`).join('\n') + '\n');
}

function borrarJsonViejos() {
  if (!fs.existsSync(CARPETA)) return;
  for (const f of fs.readdirSync(CARPETA).filter((x) => x.endsWith('.json'))) {
    fs.unlinkSync(path.join(CARPETA, f));
  }
}

// ---------------- ESTUDIOS EN MARCHA (lunes) ----------------
const HISTORIAL_ESTUDIOS = path.join(CARPETA, 'historial-estudios.txt');
const CONDICIONES_ESTUDIOS = [
  'macular degeneration', 'geographic atrophy', 'Stargardt disease', 'retinitis pigmentosa',
  'diabetic macular edema', 'retinal vein occlusion', 'macular hole', 'low vision'
];
const ESTADOS = {
  NOT_YET_RECRUITING: 'todavia no empezo a reclutar', RECRUITING: 'reclutando pacientes',
  ACTIVE_NOT_RECRUITING: 'en curso, ya sin reclutar', COMPLETED: 'terminado',
  ENROLLING_BY_INVITATION: 'reclutando por invitacion'
};

function leerHistorialEstudios() {
  if (!fs.existsSync(HISTORIAL_ESTUDIOS)) return [];
  const limite = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return fs.readFileSync(HISTORIAL_ESTUDIOS, 'utf8').split('\n').map((l) => l.split('\t'))
    .filter(([fecha, id, estado]) => fecha && id && estado && fecha >= limite);
}

// Trae de ClinicalTrials.gov los estudios actualizados en los ultimos 7 dias.
// Devuelve { texto, nuevos } o null si no hay nada / falla.
async function buscarEstudios() {
  const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const vistos = new Set(leerHistorialEstudios().map(([, id, estado]) => id + '|' + estado));
  const porId = new Map();
  for (const cond of CONDICIONES_ESTUDIOS) {
    const url = 'https://clinicaltrials.gov/api/v2/studies?format=json&pageSize=30' +
      '&query.cond=' + encodeURIComponent(cond) +
      '&filter.overallStatus=' + Object.keys(ESTADOS).join(',') +
      '&filter.advanced=' + encodeURIComponent(`AREA[LastUpdatePostDate]RANGE[${desde},MAX] AND AREA[StudyType]INTERVENTIONAL`) +
      '&sort=' + encodeURIComponent('LastUpdatePostDate:desc');
    let datos;
    try {
      datos = JSON.parse(await fetchUrl(url));
    } catch (e) {
      console.log(`Estudios (${cond}): ClinicalTrials.gov no respondio bien`);
      continue;
    }
    let cuenta = 0;
    for (const e of datos.studies || []) {
      const ps = e.protocolSection || {};
      const id = ps.identificationModule?.nctId;
      const estado = ps.statusModule?.overallStatus;
      if (!id || !estado || porId.has(id) || vistos.has(id + '|' + estado)) continue;
      const titulo = ps.identificationModule?.briefTitle || '';
      const resumenEstudio = (ps.descriptionModule?.briefSummary || '').replace(/\s+/g, ' ').slice(0, 700);
      if (esDeCeguera(titulo) || cuerpoEsParaCiegos(resumenEstudio)) continue;
      const paises = [...new Set((ps.contactsLocationsModule?.locations || []).map((l) => l.country).filter(Boolean))];
      // v12: codigo de protocolo del laboratorio (ej. MK-8748-004), para que el medico lo ubique
      const protocolo = (ps.identificationModule?.orgStudyInfo?.id || '').trim();
      porId.set(id, {
        id, estado, titulo, resumen: resumenEstudio,
        protocolo: protocolo && protocolo !== id ? protocolo : '',
        fases: (ps.designModule?.phases || []).filter((f) => f !== 'NA').join(', ') || 'sin fase',
        pacientes: ps.designModule?.enrollmentInfo?.count || '',
        sponsor: ps.sponsorCollaboratorsModule?.leadSponsor?.name || '',
        tratamientos: (ps.armsInterventionsModule?.interventions || []).map((i) => i.name).slice(0, 4).join(', '),
        paises: paises.slice(0, 6).join(', ') + (paises.length > 6 ? ` y ${paises.length - 6} paises mas` : ''),
        argentina: paises.includes('Argentina'),
        primerRegistro: ps.statusModule?.studyFirstPostDateStruct?.date || ''
      });
      cuenta++;
    }
    console.log(`Estudios (${cond}): ${cuenta} nuevos o con cambios`);
  }
  if (porId.size === 0) return null;
  // Primero los que pasan en Argentina, despues los de fase mas avanzada
  const ordenados = [...porId.values()].sort((a, b) => (b.argentina - a.argentina) || b.fases.localeCompare(a.fases));
  // v10: el mismo medicamento del mismo laboratorio sale una sola vez (los "gemelos" se anotan juntos)
  const porClave = new Map();
  for (const e of ordenados) {
    // v11: la clave es solo el medicamento (por su codigo tipo MK-8748 si lo tiene),
    // sin el laboratorio ni la enfermedad: el mismo remedio sale una sola vez por lunes
    const codigo = (e.tratamientos + ' ' + e.titulo).match(/\b[A-Z]{1,6}[- ]?\d{2,6}[A-Z]?\b/);
    const remedio = codigo ? codigo[0].replace(/[- ]/g, '').toLowerCase()
      : (e.tratamientos.split(',')[0] || e.titulo).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
    const clave = remedio;
    if (porClave.has(clave)) porClave.get(clave).gemelos.push(e);
    else porClave.set(clave, Object.assign(e, { gemelos: [] }));
  }
  const lista = [...porClave.values()].slice(0, 25);
  return { lista };
}

async function armarEstudios(links) {
  const r = await buscarEstudios();
  if (!r) return null;
  const material = r.lista.map((e) => {
    links.push('https://clinicaltrials.gov/study/' + e.id);
    return `- ${e.id}${e.protocolo ? ` (protocolo ${e.protocolo})` : ''}: ${e.titulo} | Estado: ${ESTADOS[e.estado] || e.estado} | Fase: ${e.fases}` +
      (e.pacientes ? ` | Pacientes: ${e.pacientes}` : '') + (e.sponsor ? ` | Quien lo hace: ${e.sponsor}` : '') +
      (e.tratamientos ? ` | Que prueban: ${e.tratamientos}` : '') + (e.paises ? ` | Donde: ${e.paises}` : '') +
      (e.primerRegistro ? ` | Registrado: ${e.primerRegistro}` : '') +
      (e.gemelos.length ? ` | Hay ${e.gemelos.length + 1} estudios parecidos de este mismo medicamento` : '') +
      `\n  Resumen: ${e.resumen} (link: L${links.length})`;
  }).join('\n');
  const prompt = `Sos NEXUS Daily. Arma el apartado semanal de estudios clinicos para Gabriel, que tiene baja vision (ve con un solo ojo) y sigue los avances de retina. Espanol rioplatense, hablale de vos, en Markdown.

Empeza exactamente con la linea "### 🔬 Estudios en marcha (resumen semanal)" y despues una lista de entre 3 y 8 estudios elegidos de abajo, los mas interesantes: tratamientos nuevos, fases avanzadas (fase 2 o 3), los que se hacen en Argentina, y variedad de enfermedades. Deja afuera los estudios chicos de un hospital que solo comparan tecnicas de cirugia de rutina, y todo lo que sea para personas que no ven nada (incluida la amaurosis congenita de Leber). Cada medicamento sale UNA sola vez en la lista, aunque haya estudios para distintas enfermedades o de distintos laboratorios (fijate tambien en los codigos, por ejemplo MK-8748): elegi el estudio mas avanzado o el que se haga en Argentina.

Cada estudio en UN renglon que empiece con "- " y diga: para que es en palabras simples (que enfermedad y que se prueba), la fase, quien lo hace y donde. Si se hace en Argentina, decilo primero ("En Argentina:"). Al final, los codigos del estudio: el link como enlace Markdown cuyo texto es el codigo NCT, y si tiene protocolo, el protocolo despues, por ejemplo ([NCT07705555](L3), protocolo MK-8748-004). Si no tiene protocolo, solo el NCT. Copia los codigos exactos, sin cambiarles nada. Si el estado es "terminado", aclara que termino y que hay que esperar los resultados. No inventes datos. No uses las palabras "ceguera", "ciego" o "ciega". Escribi de corrido, sin corregirte en el medio (nada de "perdon" ni puntos suspensivos). Nada de introducciones ni cierres: solo el titulo y la lista.

=== ESTUDIOS DE LA SEMANA (ClinicalTrials.gov) ===
${material}`;
  const texto = limpiarAutocorrecciones((await llamarClaude(prompt)).trim());
  return { texto, estudios: r.lista };
}

// 14 dic 2026: a veces el modelo se corrige en el medio ("se prueba OLX... perdon, el farmaco").
// Se borra la palabra equivocada y el "perdon".
function limpiarAutocorrecciones(t) {
  return t.replace(/\S+\s*(?:…|\.\.\.)\s*perd[oó]n,?\s*/gi, '')
    .replace(/\s*\(?perd[oó]n,?\s*(?:quise decir|digo)\)?\s*/gi, ' ');
}

function guardarHistorialEstudios(hoy, texto, estudios) {
  // Solo se anotan los estudios que el modelo efectivamente publico
  const publicados = estudios.filter((e) => texto.includes('clinicaltrials.gov/study/' + e.id))
    .flatMap((e) => [e, ...(e.gemelos || [])]);
  const filas = [...leerHistorialEstudios(), ...publicados.map((e) => [hoy, e.id, e.estado])];
  fs.writeFileSync(HISTORIAL_ESTUDIOS, filas.map((f) => f.join('\t')).join('\n') + '\n');
}

// ---------------- VERSION CORTA PARA GASTON (v11) ----------------
const LIMITE_GASTON = 1900;

function textoPlano(md) {
  return md.replace(/\[([^\]]+)\]\[\d+\]/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}

function recortar(texto, limite) {
  if (texto.length <= limite) return texto;
  // Se corta por notas enteras, nunca a mitad de frase
  const partes = texto.split(/\n\n/);
  let salida = '';
  for (const p of partes) {
    if ((salida + '\n\n' + p).length > limite) break;
    salida = salida ? salida + '\n\n' + p : p;
  }
  return salida;
}

// 18 dic 2026: se colo un parrafo interno ("Nota: no inclui...") antes de la firma.
// Se borran los parrafos que hablan de lo que se incluyo o se dejo afuera.
function limpiarNotasInternas(texto) {
  const interno = /^(nota|aclaraci[oó]n|observaci[oó]n)\s*:|\b(no inclu[ií]|dej[eé] afuera|dej[eé] fuera|omit[ií]|no corresponde inventar)/i;
  return texto.split(/\n\n/).filter(p => !interno.test(p.trim())).join('\n\n').trim();
}

async function versionGaston(hoy, resumen) {
  const corte = resumen.indexOf('## 🤖');
  const vision = textoPlano(corte >= 0 ? resumen.slice(0, corte) : resumen);
  const encabezado = `Novedades de retina y baja visión - ${hoy.split('-').reverse().join('/')}`;
  // 14 dic 2026: los lunes puede no haber notas pero si estudios; antes se cortaba aca
  // y a Gaston le llegaba solo "Hoy no hubo novedades" sin los estudios.
  const hayEstudios = /Estudios en marcha/i.test(vision);
  if (!hayEstudios && (!vision.replace(/Baja visión/i, '').trim() || /Hoy no hubo novedades/i.test(vision))) {
    return `${encabezado}\n\nHoy no hubo novedades.\n\nClaude`;
  }
  const prompt = `Reescribi este resumen de novedades para mandarselo por Instagram a un medico oftalmologo especialista en retina. Espanol rioplatense, tono neutro y profesional, sin hablarle a nadie en particular. Texto plano: sin Markdown, sin asteriscos, sin numerales, sin links. Puede usar terminos medicos tecnicos.

Formato: cada nota en un parrafo corto que empiece con el titulo, dos puntos y lo concreto (que se probo, en cuantos pacientes, resultado, etapa) y al final la fuente entre parentesis. Si hay estudios clinicos, ponelos al final bajo la linea "Estudios en marcha:", uno por renglon empezando con "- ", con medicamento, enfermedad, fase, laboratorio y al final los codigos exactos (el NCT y, si figura, el protocolo, por ejemplo NCT07705555, protocolo MK-8748-004). Copia los nombres de medicamentos y enfermedades tal cual. No agregues introduccion ni cierre ni datos que no esten. Si no hay estudios, no pongas la linea "Estudios en marcha:" ni expliques por que. Nunca escribas notas, aclaraciones ni comentarios sobre lo que incluiste o dejaste afuera: el texto va tal cual al medico.

Largo maximo: ${LIMITE_GASTON - encabezado.length - 50} caracteres en total. Si no entra todo, deja afuera las notas menos importantes para un retinologo (eventos, accesibilidad) antes que los tratamientos.

=== RESUMEN ===
${vision}`;
  let cuerpo = limpiarNotasInternas(textoPlano((await llamarClaude(prompt)).trim()));
  // 7 dic 2026: firma "Claude" (pedido de Gabriel del 24 nov)
  return recortar(`${encabezado}\n\n${cuerpo}`, LIMITE_GASTON - 10) + '\n\nClaude';
}

async function principal() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('Falta el secreto ANTHROPIC_API_KEY');
  }

  const hoy = fechaBuenosAires();

  // 9 nov 2026: GitHub atrasa la corrida programada varias horas. Si para entonces
  // ya se genero la edicion del dia (a mano o por un cambio del script), no se repite.
  const ultimo = path.join(CARPETA, 'latest.md');
  if (process.env.GITHUB_EVENT_NAME === 'schedule' && fs.existsSync(ultimo) &&
      fs.readFileSync(ultimo, 'utf8').startsWith(`# NEXUS Daily - ${hoy}`)) {
    console.log(`La edicion de ${hoy} ya existe: la corrida programada no hace nada`);
    return;
  }

  // v8: prueba del apartado de estudios, sin tocar la edicion del dia
  if (process.env.ESTUDIOS_PRUEBA) {
    const links = [];
    const est = await armarEstudios(links);
    let t = est ? est.texto : '(no hubo estudios nuevos en la semana)';
    t = t.replace(/\(\s*L(\d+)\s*\)/g, (x, n) => '(' + (links[Number(n) - 1] || '') + ')');
    console.log('===== PRUEBA ESTUDIOS =====\n' + t);
    return;
  }

  const yaVistos = new Set();
  const links = [];
  const historial = leerHistorial();
  const publicados = new Set(historial.map(([, l]) => l));
  const titulosViejos = leerTitulos();
  console.log(`Historial: ${publicados.size} links ya publicados`);

  const vision = await leerSeccion(FUENTES_VISION, yaVistos, links, publicados, false, true);
  const ia = await leerSeccion(FUENTES_IA, yaVistos, links, publicados, true);

  if (process.env.DIAGNOSTICO) {
    console.log('Modo diagnostico: no se genera informe');
    return;
  }

  if (vision.conDatos + ia.conDatos === 0) {
    throw new Error('No se pudo leer ninguna fuente');
  }

  const prompt = `Sos NEXUS Daily. Hoy es ${hoy}. Arma un informe en espanol rioplatense, en Markdown, con DOS secciones en este orden. Cada seccion lleva lo que haya: en baja vision todas las notas buenas que encuentres (hasta 6), aunque sean pocas; en IA entre 4 y 6. No recortes una seccion para emparejarla con la otra.

## 👁️ Baja visión
Para Gabriel, que tiene baja vision (ve con un solo ojo) y le interesa: ayudas opticas y electronicas (lupas, lentes y gafas con pantalla), apps, accesibilidad, y avances de tratamiento de retina (degeneracion macular, optogenetica, implante PRIMA, cirugia de retina, terapia genica).
Reglas de esta seccion:
- EXCLUIR todo lo que sea para personas ciegas o sobre ceguera (bastones, perros guia, movilidad para ciegos, braille, lectores de pantalla, apps o aparatos que se manejan solo por audio porque el usuario no ve). Fijate en el "Texto de la nota": si esta pensada para gente que no ve, va afuera. Gabriel lo pidio expresamente y es firme.
- No uses nunca las palabras "ceguera", "ciego" o "ciega". Si un tratamiento evita perder la vista, deci "perdida de vision".
- Tambien afuera las enfermedades de perdida total de vision desde el nacimiento o la infancia (amaurosis congenita de Leber y parecidas), aunque sea un tratamiento.
- Lo que cuenta es PARA QUIEN es el producto o el avance, no quien lo hizo: si los creadores o protagonistas tienen baja vision pero el tema es otro (lengua de senas, sordera, movilidad, negocios, deportes), va afuera.
- Hay notas en ingles: traducilas al espanol (titulo y resumen). Si la nota en ingles y una en espanol cuentan lo mismo, quedate con la que tenga mas datos.
- Afuera los eventos presenciales (foros, jornadas, congresos, cursos, charlas) que se hagan fuera de Argentina: Gabriel vive en Buenos Aires y no le sirven. Los de Argentina y los que se pueden ver online si entran.
- Las notas sobre empresas (compras, inversiones, acuerdos) solo entran si vienen de un medio reconocido o del comunicado oficial de la empresa.
- Si hay un ateneo o video de retina de Laboratorios Poen o del Consejo Argentino de Oftalmologia, o un episodio de Canal Retina, mencionalo siempre y decile que lo puede ver en el link.

## 🤖 Inteligencia artificial
Seccion que despues lee Claude en otra conversacion: novedades de Anthropic, avances importantes de otros laboratorios y modelos, e IA aplicada a la vision y la accesibilidad.
Reglas de esta seccion:
- Si hay alguna nota de IA aplicada a la vista, la oftalmologia o la baja vision, ponela primero.
- Las notas en ingles, traducilas al espanol.
- Ignorar ofertas, ventas, gadgets y todo lo que no sea IA.

Reglas generales:
- Quien lee el informe: Gabriel la seccion de baja vision, y Claude (en otra conversacion) la de IA. En la de baja vision podes hablarle a Gabriel de vos. En la de IA escribi en tono neutro, sin dirigirte a nadie. Nunca escribas frases como "para vos y para Gabriel" ni le hables a Claude.
- Variedad: maximo 2 notas sobre el mismo tema (por ejemplo, optogenetica). Si hay varias del mismo tema, quedate con la mas concreta y deja lugar a otros temas (lentes, apps, ayudas opticas).
- Maximo 2 notas por fuente en todo el informe.
- UN SOLO ANUNCIO, UNA SOLA NOTA: si dos fuentes cuentan el mismo lanzamiento o hecho (por ejemplo, el mismo modelo nuevo contado por el laboratorio y por un diario), sale una sola vez; junta los datos de las dos en esa nota.
- Cada nota: **titulo en negrita**, despues un resumen de 1 a 3 lineas con lo concreto: que se hizo, quien, en cuantos pacientes o con que resultado, y en que etapa esta (por ejemplo: ensayo, aprobado, a la venta). Al final la fuente entre parentesis.
- El resumen sale del "Texto de la nota". No repitas el titulo con otras palabras: conta lo que el titulo no dice.
- Cada resumen termina con una frase completa y despues la fuente. Nunca uses puntos suspensivos ("..." o "…") ni dejes una frase cortada, aunque el texto de la nota venga cortado.
- Sin relleno: si de una nota solo tenes el titulo, escribi UNA linea corta y concreta sobre de que trata. Nunca escribas "segun el titulo" ni nada parecido. Prohibido completar con frases vacias o supuestas como "es un tema que te interesa", "es una de las lineas que mas te interesan", "la nota no trae mas detalles", "el titulo aclara que...", "esta ubicada en el rastreo de...". No le digas a Gabriel que le interesa algo: eso ya lo sabe.
- Los links vienen como codigos (L1, L2, L3...). Si la nota tiene codigo, pone la fuente como enlace Markdown con ese codigo tal cual, por ejemplo: ([Infobae](L7)). No inventes codigos.
- En las notas de busqueda de noticias, la fuente es el medio que aparece al final del titulo (despues del guion); sacalo del titulo y no lo repitas en el titulo en negrita.
- NO REPETIR: abajo esta la lista de noticias ya publicadas en dias anteriores. Si una nota cuenta el mismo hecho que alguna de esa lista (aunque sea de otro medio o con otro titulo), dejala afuera. Solo entra si trae un hecho nuevo (por ejemplo, un resultado o una aprobacion que antes no estaba).
- SOLO NOVEDADES (regla firme): hoy es ${hoy}. Deja afuera toda nota cuyo hecho principal (anuncio, lanzamiento, acuerdo, informe, resultado) ocurrio hace mas de 10 dias, aunque el articulo sea nuevo. Lee las fechas que aparecen en el "Texto de la nota" y en el titulo: si dice que el anuncio fue, por ejemplo, "el 27 de octubre" y hoy es 14 de noviembre, va afuera. En la seccion de baja vision el limite es 30 dias. Ante la duda, si el texto menciona una fecha vieja para el hecho principal, deja la nota afuera.
- NOMBRES TAL CUAL: los nombres de productos, programas, medicamentos, fallas de seguridad, empresas y personas se copian exactamente como estan en el texto de la nota. No los traduzcas, no los corrijas ni los "arregles" (por ejemplo, si la nota dice "Log4Shell", es "Log4Shell").
- Usa solo la informacion de abajo: no inventes datos. Si una seccion no tiene material, deci "Hoy no hubo novedades".
- No pongas titulo principal: empeza directamente por "## 👁️ Baja visión".

=== YA PUBLICADAS (NO REPETIR) ===
${titulosViejos.map(([, t]) => '- ' + t).join('\n') || '(ninguna)'}

=== MATERIAL DE BAJA VISION ===
${vision.texto || '(sin notas hoy)'}
=== MATERIAL DE IA ===
${ia.texto || '(sin notas hoy)'}`;

  let resumen = await llamarClaude(prompt);
  resumen = limpiarAutocorrecciones(resumen.replace(/^\s*#\s+[^\n]*\n+/, '').trim());

  // v8: los lunes, apartado de estudios en marcha al final de la seccion de baja vision
  let estudios = null;
  const esLunes = new Date(hoy + 'T12:00:00Z').getUTCDay() === 1;
  if (esLunes) {
    try {
      estudios = await armarEstudios(links);
    } catch (e) {
      console.warn('Aviso: no se pudo armar el apartado de estudios:', e.message);
    }
    if (estudios && estudios.texto) {
      const corte = resumen.indexOf('## 🤖');
      resumen = corte >= 0
        ? resumen.slice(0, corte).trimEnd() + '\n\n' + estudios.texto + '\n\n' + resumen.slice(corte)
        : resumen + '\n\n' + estudios.texto;
    }
  }

  // Cambiar los codigos L1, L2... por referencias numeradas [1], [2]...
  // Los links largos (Google News) van todos juntos al pie, asi el texto queda limpio.
  const usados = [];
  resumen = resumen.replace(/\[([^\]]+)\]\(\s*L(\d+)\s*\)/g, (todo, nombre, n) => {
    const link = links[Number(n) - 1];
    if (!link) return nombre; // codigo sin link valido: queda solo el nombre
    let num = usados.indexOf(link) + 1;
    if (!num) num = usados.push(link);
    return `[${nombre}][${num}]`;
  });
  // v10: puntos suspensivos pegados a la fuente: "(…[Medio][3])" o "... ([Medio][3])"
  resumen = resumen.replace(/\(\s*(?:…|\.\.\.)\s*(\[[^\]]+\]\[\d+\])/g, '($1');
  resumen = resumen.replace(/\s*(?:…|\.\.\.)\s*(\(\[[^\]]+\]\[\d+\])/g, '. $1').replace(/([.!?])\. \(\[/g, '$1 ([');
  // v7: a veces el modelo deja la fuente con doble parentesis: (([Medio][1]))
  resumen = resumen.replace(/\(\((\[[^\]]+\]\[\d+\])\)\)/g, '($1)');
  if (usados.length) {
    resumen += '\n\n---\nLinks:\n\n' + usados.map((l, i) => `[${i + 1}]: ${l}`).join('\n');
  }

  if (!fs.existsSync(CARPETA)) fs.mkdirSync(CARPETA);
  borrarJsonViejos();

  fs.writeFileSync(
    path.join(CARPETA, 'latest.md'),
    `# NEXUS Daily - ${hoy}\n\n${resumen}\n`
  );

  if (estudios && estudios.texto) guardarHistorialEstudios(hoy, resumen, estudios.estudios);

  // v11: version corta para Gaston (por Instagram, que corta los mensajes largos)
  try {
    fs.writeFileSync(path.join(CARPETA, 'gaston.txt'), await versionGaston(hoy, resumen) + '\n');
  } catch (e) {
    console.warn('Aviso: no se pudo armar la version para Gaston:', e.message);
  }

  // Anotar en el historial los links publicados hoy
  const nuevos = [];
  for (const l of usados) {
    nuevos.push([hoy, l]);
    if (originales[l]) nuevos.push([hoy, originales[l]]);
  }
  guardarHistorial([...historial, ...nuevos]);

  // Anotar los titulos publicados hoy
  const titulosHoy = [...resumen.matchAll(/^\*\*([^*]+)\*\*/gm)].map((m) => [hoy, m[1].replace(/\t/g, ' ').trim()]);
  fs.writeFileSync(HISTORIAL_TITULOS, [...titulosViejos, ...titulosHoy].map(([f, t]) => `${f}\t${t}`).join('\n') + '\n');

  console.log('Listo:', hoy, `(vision: ${vision.conDatos} fuentes, IA: ${ia.conDatos} fuentes)`);
}

principal().catch((err) => {
  console.error(err);
  process.exit(1);
});
