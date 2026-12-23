// ============================================
// DISCOS APP - Aniversarios de discos
// ============================================

const APP_KEY = 'mis_discos_app';
const APP_PIN = '1521';

// ============================================
// IndexedDB PARA TAPAS
// ============================================

const TAPAS_DB = 'MisDiscosTapas';
const TAPAS_STORE = 'tapas';
let tapasDB = null;

function openTapasDB() {
    return new Promise((resolve, reject) => {
        if (tapasDB) { resolve(tapasDB); return; }
        const req = indexedDB.open(TAPAS_DB, 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(TAPAS_STORE)) {
                db.createObjectStore(TAPAS_STORE);
            }
        };
        req.onsuccess = (e) => { tapasDB = e.target.result; resolve(tapasDB); };
        req.onerror = () => reject(req.error);
    });
}

async function dbGetTapa(id) {
    const db = await openTapasDB();
    return new Promise((resolve) => {
        const tx = db.transaction(TAPAS_STORE, 'readonly');
        const req = tx.objectStore(TAPAS_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
    });
}

async function dbSetTapa(id, dataUrl) {
    const db = await openTapasDB();
    return new Promise((resolve) => {
        const tx = db.transaction(TAPAS_STORE, 'readwrite');
        tx.objectStore(TAPAS_STORE).put(dataUrl, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

async function dbDeleteTapa(id) {
    const db = await openTapasDB();
    return new Promise((resolve) => {
        const tx = db.transaction(TAPAS_STORE, 'readwrite');
        tx.objectStore(TAPAS_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

async function loadTapasFromDB() {
    for (const d of discos) {
        if (!d.tapa) {
            const saved = await dbGetTapa(d.id);
            if (saved) d.tapa = saved;
        }
    }
}

// ============================================
// LOGIN
// ============================================

function checkLogin() {
    return localStorage.getItem('mis_discos_auth') === 'ok';
}

function doLogin() {
    const input = document.getElementById('login-password').value;
    if (input === APP_PIN) {
        localStorage.setItem('mis_discos_auth', 'ok');
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('app-main').classList.remove('hidden');
        init();
    } else {
        document.getElementById('login-error').classList.remove('hidden');
        document.getElementById('login-password').value = '';
        document.getElementById('login-password').focus();
    }
}

// Arranque: ¿está logueado?
if (checkLogin()) {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-main').classList.remove('hidden');
} else {
    document.getElementById('btn-login').addEventListener('click', doLogin);
    document.getElementById('login-password').addEventListener('keydown', e => {
        if (e.key === 'Enter') doLogin();
    });
}

// ============================================
// DATOS Y ESTADO
// ============================================

let discos = JSON.parse(localStorage.getItem(APP_KEY)) || [];
let currentSort = 'aniversario';
let currentFilter = 'todos';
let currentSearch = '';
let cotizacionBlue = null;
let cotizacionFecha = null;
let cotizacionFuente = '';
let cotizacionFetchedAt = 0;
const COTIZACION_KEY = 'mis_discos_cotizacion';
const COTIZACION_MAX_EDAD = 30 * 60 * 1000; // 30 minutos

// ============================================
// ELEMENTOS DEL DOM
// ============================================

const elements = {
    form: document.getElementById('disco-form'),
    discogsUrl: document.getElementById('discogs-url'),
    btnFetchDiscogs: document.getElementById('btn-fetch-discogs'),
    listaAniversarios: document.getElementById('lista-aniversarios'),
    listaColeccion: document.getElementById('lista-coleccion'),
    notificationBanner: document.getElementById('notification-banner'),
    btnAllowNotif: document.getElementById('btn-allow-notif'),
    btnDenyNotif: document.getElementById('btn-deny-notif'),
    artista: document.getElementById('artista'),
    album: document.getElementById('album'),
    fecha: document.getElementById('fecha'),
    formato: document.getElementById('formato'),
    sello: document.getElementById('sello'),
    genero: document.getElementById('genero'),
    notas: document.getElementById('notas'),
    resena: document.getElementById('resena'),
    fechaAviso: document.getElementById('fecha-aviso'),
    fechaAvisoText: document.querySelector('.fecha-aviso-text'),
    searchArtista: document.getElementById('search-artista'),
    searchAlbum: document.getElementById('search-album'),
    btnSearchWiki: document.getElementById('btn-search-wiki'),
    searchLoading: document.getElementById('search-loading'),
    tapaFile: document.getElementById('tapa-file'),
    btnTapaCamera: document.getElementById('btn-tapa-camera'),
    tapaPreview: document.getElementById('tapa-preview'),
    tapaPreviewImg: document.getElementById('tapa-preview-img'),
    tapaPlaceholder: document.getElementById('tapa-placeholder'),
    tapaRemove: document.getElementById('tapa-remove')
};

let tapaDataUrl = null;

// ============================================
// COTIZACIÓN DÓLAR BLUE
// ============================================

// v0.9.44 — cotización guardada con fecha y fuente. Se reutiliza durante
// 30 minutos y se refresca al volver a la pestaña o con el botón ↻.
function guardarCotizacion() {
    try {
        localStorage.setItem(COTIZACION_KEY, JSON.stringify({
            compra: cotizacionBlue,
            fecha: cotizacionFecha,
            fuente: cotizacionFuente,
            fetchedAt: new Date().toISOString()
        }));
    } catch (e) { /* almacenamiento lleno: no es crítico */ }
}

function cargarCotizacionGuardada() {
    try {
        const c = JSON.parse(localStorage.getItem(COTIZACION_KEY) || 'null');
        if (c && Number(c.compra) > 0) {
            cotizacionBlue = Number(c.compra);
            cotizacionFecha = c.fecha || null;
            cotizacionFuente = c.fuente || '';
            cotizacionFetchedAt = Date.parse(c.fetchedAt) || 0;
        }
    } catch (e) { /* caché corrupta: se descarta */ }
}

function textoFechaCotizacion() {
    if (!cotizacionFecha) return '';
    const f = new Date(cotizacionFecha);
    if (isNaN(f.getTime())) return '';
    try {
        return new Intl.DateTimeFormat('es-AR', {
            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
        }).format(f);
    } catch (e) { return ''; }
}

function mostrarCotizacion() {
    if (cotizacionBlue) {
        const display = document.getElementById('dolar-blue-display');
        if (display) {
            display.textContent = `$${cotizacionBlue.toLocaleString('es-AR')}`;
            const detalle = [textoFechaCotizacion(), cotizacionFuente].filter(Boolean).join(' · ');
            display.title = detalle ? `Dólar blue compra — ${detalle}` : 'Dólar blue compra';
        }
        const fechaEl = document.getElementById('dolar-blue-fecha');
        if (fechaEl) {
            fechaEl.textContent = [textoFechaCotizacion(), cotizacionFuente].filter(Boolean).join(' · ');
        }
        // El modal puede estar abierto mientras llega la cotización
        const editDisplay = document.getElementById('edit-dolar-display');
        if (editDisplay) editDisplay.textContent = `$${cotizacionBlue.toLocaleString('es-AR')}`;
        const editPrecio = document.querySelector('#edit-precio-usd');
        const editArs = document.getElementById('edit-precio-ars-display');
        if (editArs) {
            const u = parseFloat(editPrecio && editPrecio.value);
            editArs.textContent = (!isNaN(u) && u > 0)
                ? `$${(u * cotizacionBlue).toLocaleString('es-AR', { maximumFractionDigits: 0 })}` : '—';
        }
        calcularPrecioArs();
        // Los discos guardaban la cotización al crearse: al llegar una
        // nueva hay que repintar los precios en ARS de toda la colección.
        try { if (discos && discos.length) renderAll(); } catch (e) { /* init aún no renderiza */ }
    }
}

function aplicarCotizacion(compra, fecha, fuente) {
    const v = Number(compra);
    if (!isFinite(v) || v <= 0) return false;
    cotizacionBlue = v;
    cotizacionFecha = fecha || null;
    cotizacionFuente = fuente || '';
    cotizacionFetchedAt = Date.now();
    guardarCotizacion();
    mostrarCotizacion();
    return true;
}

async function fetchJSONCotizacion(url, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 8000);
    try {
        const resp = await fetch(url, {
            signal: ctrl.signal,
            cache: 'no-store',
            headers: { 'Accept': 'application/json' }
        });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return await resp.json();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchCotizacionBlue(opciones) {
    const forzar = !!(opciones && opciones.forzar);
    const display = document.getElementById('dolar-blue-display');
    // Con caché reciente no se pide nada (salvo click manual en ↻)
    if (!forzar && cotizacionBlue && Date.now() - cotizacionFetchedAt < COTIZACION_MAX_EDAD) {
        mostrarCotizacion();
        return;
    }

    // Fuente 1: dolarapi.com — respuesta chica (~150 bytes) y con fecha
    try {
        const d = await fetchJSONCotizacion('https://dolarapi.com/v1/dolares/blue');
        if (aplicarCotizacion(d && d.compra, d && d.fechaActualizacion, 'dolarapi.com')) return;
    } catch (e) { /* probar la siguiente fuente */ }

    // Fuente 2: la original argentinadatos (histórico de 3 MB, último blue)
    try {
        const arr = await fetchJSONCotizacion('https://api.argentinadatos.com/v1/cotizaciones/dolares', 12000);
        const blues = Array.isArray(arr) ? arr.filter(x => x.casa === 'blue') : [];
        const ultimo = blues[blues.length - 1];
        if (aplicarCotizacion(ultimo && ultimo.compra, ultimo && ultimo.fecha, 'argentinaDatos')) return;
    } catch (e) { /* probar la última fuente */ }

    // Fuente 3: monedapi.ar
    try {
        const m = await fetchJSONCotizacion('https://monedapi.ar/api/v2/usd/blue');
        if (aplicarCotizacion(m && m.buy, m && m.updatedAt, 'monedapi.ar')) return;
    } catch (e) { /* sin fuentes disponibles */ }

    if (display && !cotizacionBlue) display.textContent = 'Error - click ↻';
    else if (display) display.title = 'Sin conexión: se muestra la última cotización conocida';
}

// v0.9.44 — al volver a la pestaña, refrescar si la caché es vieja.
// Se registra una sola vez (init() puede correr dos veces: login y load).
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && cotizacionBlue && Date.now() - cotizacionFetchedAt > COTIZACION_MAX_EDAD) {
        fetchCotizacionBlue();
    }
});

function calcularPrecioArs() {
    const arsDisplay = document.getElementById('precio-ars-display');
    const precioUsd = parseFloat(document.getElementById('precio-usd').value);
    if (!isNaN(precioUsd) && precioUsd > 0 && cotizacionBlue) {
        arsDisplay.textContent = `$${(precioUsd * cotizacionBlue).toLocaleString('es-AR', {maximumFractionDigits: 0})}`;
    } else {
        arsDisplay.textContent = '—';
    }
}

function calcularPrecioArsModal(input) {
    const arsDisplay = document.getElementById('edit-precio-ars-display');
    if (!arsDisplay) return;
    const precioUsd = parseFloat(input.value);
    if (!isNaN(precioUsd) && precioUsd > 0 && cotizacionBlue) {
        arsDisplay.textContent = `$${(precioUsd * cotizacionBlue).toLocaleString('es-AR', {maximumFractionDigits: 0})}`;
    } else {
        arsDisplay.textContent = '—';
    }
}

// ============================================
// UTILIDADES DE IMAGEN
// ============================================

function resizeImage(dataUrl, maxSize = 300) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            let { width, height } = img;
            if (width > height) {
                if (width > maxSize) { height = height * maxSize / width; width = maxSize; }
            } else {
                if (height > maxSize) { width = width * maxSize / height; height = maxSize; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.6));
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
}

async function descargarTapa(url) {
    // Intentar convertir a base64 vía proxy; si falla, devolver la URL directa
    const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(url)}&w=400&h=400&output=jpg&q=70`;
    try {
        const response = await fetch(proxyUrl);
        if (response.ok) {
            const blob = await response.blob();
            if (blob.type.startsWith('image/')) {
                return await new Promise((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (e) => resolve(e.target.result);
                    reader.readAsDataURL(blob);
                });
            }
        }
    } catch (e) { /* proxy no disponible */ }
    // Fallback: devolver la URL directa (el <img> la puede mostrar)
    if (url.startsWith('http')) return url;
    return null;
}

function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================
// UTILIDADES DE FECHA
// ============================================

function parseDate(dateStr) {
    if (!dateStr) return new Date();
    const parts = dateStr.split('-');
    const year = parseInt(parts[0]);
    const month = parts[1] ? parseInt(parts[1]) - 1 : 0;
    const day = parts[2] ? parseInt(parts[2]) : 1;
    return new Date(year, month, day);
}

function formatDate(date) {
    return date.toLocaleDateString('es-AR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });
}

function formatDateShort(dateStr) {
    const d = parseDate(dateStr);
    const day = d.getDate();
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
}

function fechaCorta(disco) {
    return (disco.fechaAprox ? '~' : '') + formatDateShort(disco.fecha);
}

function edicionCorta(disco) {
    if (!disco.anioEdicion) return '';
    return `Ed. ${disco.edicionAprox ? '~' : ''}${disco.anioEdicion}`;
}

function getDiasHastaAniversario(fechaLanzamiento) {
    if (!fechaLanzamiento) return 999;
    
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    
    const fecha = parseDate(fechaLanzamiento);
    const mes = fecha.getMonth();
    const dia = fecha.getDate();
    
    let proximoAniversario = new Date(hoy.getFullYear(), mes, dia);
    
    if (proximoAniversario < hoy) {
        proximoAniversario = new Date(hoy.getFullYear() + 1, mes, dia);
    }
    
    const diff = proximoAniversario - hoy;
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function getAnniversaryYear(fechaLanzamiento) {
    if (!fechaLanzamiento) return '?';
    
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fecha = parseDate(fechaLanzamiento);
    let anniversaryYear = hoy.getFullYear();
    
    const proximo = new Date(anniversaryYear, fecha.getMonth(), fecha.getDate());
    if (proximo < hoy) {
        anniversaryYear++;
    }
    
    return anniversaryYear - fecha.getFullYear();
}

// ============================================
// GUARDAR Y CARGAR
// ============================================

function guardarDiscos() {
    for (const d of discos) {
        if (d.tapa && d.tapa.startsWith('data:')) {
            dbSetTapa(d.id, d.tapa).catch(() => {});
        }
    }
    const sinTapas = discos.map(d => {
        const { tapa, ...rest } = d;
        return rest;
    });
    try {
        localStorage.setItem(APP_KEY, JSON.stringify(sinTapas));
    } catch (e) {
        console.error('localStorage lleno:', e);
    }
}

function generarId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

function discoExiste(album, artista, formato) {
    const fmt = (formato || '').toLowerCase();
    return discos.some(d =>
        d.album.toLowerCase() === album.toLowerCase() &&
        d.artista.toLowerCase() === artista.toLowerCase() &&
        (d.formato || '').toLowerCase() === fmt
    );
}

function titleCase(str) {
    if (!str) return str;
    const articles = ['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'a', 'al', 'con', 'por', 'para', 'en', 'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with'];
    return str.toLowerCase().split(' ').map((word, i) => {
        if (i === 0 || !articles.includes(word)) {
            return word.charAt(0).toUpperCase() + word.slice(1);
        }
        return word;
    }).join(' ');
}

function getEstadoClass(estado) {
    if (!estado) return '';
    if (estado.startsWith('M')) return 'estado-mint';
    if (estado.startsWith('NM')) return 'estado-nm';
    if (estado.startsWith('EX')) return 'estado-ex';
    if (estado.startsWith('VG')) return 'estado-vg';
    if (estado.startsWith('G')) return 'estado-g';
    if (estado === 'F') return 'estado-f';
    return 'estado-poor';
}

// ============================================
// WIKIPEDIA API - Para fechas exactas
// ============================================

async function buscarFechaWikipedia(artista, album) {
    // Intentar en español primero, luego en inglés, luego MusicBrainz
    const wikis = [
        { lang: 'es', months: { enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06', julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12' }},
        { lang: 'en', months: { january: '01', february: '02', march: '03', april: '04', may: '05', june: '06', july: '07', august: '08', september: '09', october: '10', november: '11', december: '12' }}
    ];
    
    let bestResult = null;
    
    // 1. Intentar Wikipedia (ES → EN)
    for (const wiki of wikis) {
        try {
            const result = await buscarEnWiki(artista, album, wiki.lang, wiki.months);
            if (result && result.fecha) {
                const parts = result.fecha.split('-');
                const isComplete = parts[1] !== '01' || parts[2] !== '01';
                if (isComplete) return result;
                if (!bestResult) bestResult = result;
            }
        } catch (e) {
            console.log(`Error en Wiki ${wiki.lang}:`, e);
        }
    }
    
    // 2. Intentar MusicBrainz
    try {
        const mbResult = await buscarEnMusicBrainz(artista, album);
        if (mbResult && mbResult.fecha) {
            const parts = mbResult.fecha.split('-');
            const isComplete = parts[1] !== '01' || parts[2] !== '01';
            if (isComplete) {
                // Combinar con mejor resultado de Wikipedia (para sello/género)
                return {
                    fecha: mbResult.fecha,
                    sello: bestResult?.sello || null,
                    genero: mbResult.genero || bestResult?.genero || null
                };
            }
            if (!bestResult) bestResult = { fecha: mbResult.fecha, sello: null, genero: mbResult.genero };
        }
    } catch (e) {
        console.log('Error en MusicBrainz:', e);
    }
    
    return bestResult || { fecha: null, sello: null, genero: null };
}

async function buscarEnWiki(artista, album, lang, months) {
    // Buscar con "album" para ser más específico
    const searchQuery = `${artista} ${album} album`;
    const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchQuery)}&format=json&origin=*`;
    
    const searchResponse = await fetch(searchUrl);
    if (!searchResponse.ok) return null;
    
    const searchData = await searchResponse.json();
    if (!searchData.query?.search?.length) return null;
    
    console.log('Wiki search results:', searchData.query.search.map(r => r.title));
    
    // Preferir resultados que coincidan con el nombre del álbum
    let pageTitle = null;
    const albumLower = album.toLowerCase();
    const albumNormalized = albumLower.replace(/\.\.\./g, '…').replace(/…/g, '…');
    
    // Helper: verificar si una página es sobre una persona (no un álbum)
    function esPaginaDePersona(wikitext) {
        return /\|\s*(?:birth_date|nacimiento|born|fecha\s*de\s*nacimiento)\s*=/i.test(wikitext) ||
               /\{\{(?:Ficha de persona|Infobox person|Biografía)/i.test(wikitext);
    }
    
    // Helper: verificar si es página de desambiguación
    function esDesambiguacion(wikitext) {
        return /\{\{[Dd]esambiguaci/.test(wikitext) || /\[\[Desambiguación\]\]/i.test(wikitext);
    }
    
    // Helper: verificar si un título sugiere que es un álbum
    function esTituloDeAlbum(title) {
        const t = title.toLowerCase();
        return t.includes('album') || t.includes('álbum') || t.includes('(álbum') || t.includes('(album');
    }
    
    // Helper: comparar nombres de álbum normalizando ellipsis
    function albumMatch(titulo, busqueda) {
        const t = titulo.toLowerCase().replace(/\.\.\./g, '…');
        const b = busqueda.toLowerCase().replace(/\.\.\./g, '…');
        return t.includes(b) || b.includes(t);
    }
    
    // Filtrar resultados: excluir desambiguaciones
    const searchResults = searchData.query.search.filter(r => {
        const t = r.title.toLowerCase();
        return !t.includes('desambiguación') && !t.includes('(desambiguación)');
    });
    
    // Primero: buscar match exacto en títulos que parezcan álbumes
    for (const result of searchResults) {
        if (albumMatch(result.title, album) && esTituloDeAlbum(result.title)) {
            pageTitle = result.title;
            break;
        }
    }
    
    // Segundo: buscar match exacto sin importar si tiene "album" en título
    if (!pageTitle) {
        for (const result of searchResults) {
            if (albumMatch(result.title, album)) {
                pageTitle = result.title;
                break;
            }
        }
    }
    
    // Tercero: includes con ellipsis normalizado
    if (!pageTitle) {
        for (const result of searchResults) {
            if (albumMatch(result.title, album) && esTituloDeAlbum(result.title)) {
                pageTitle = result.title;
                break;
            }
        }
    }
    
    // Cuarto: último recurso includes
    if (!pageTitle) {
        for (const result of searchResults) {
            if (albumMatch(result.title, album)) {
                pageTitle = result.title;
                break;
            }
        }
    }
    
    if (!pageTitle) return null;
    
    console.log('Wiki page seleccionada:', pageTitle);
    
    // Obtener wikitext Y HTML renderizado
    const pageUrl = `https://${lang}.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&prop=wikitext|text&format=json&origin=*`;
    
    const pageResponse = await fetch(pageUrl);
    if (!pageResponse.ok) return null;
    
    const pageData = await pageResponse.json();
    const wikitext = pageData.parse?.wikitext?.['*'] || '';
    const html = pageData.parse?.text?.['*'] || '';
    
    console.log('Wiki wikitext inicio:', wikitext.substring(0, 300));
    
    // Si la página es desambiguación o sobre una persona, Intentar con el siguiente resultado
    if (esPaginaDePersona(wikitext) || esDesambiguacion(wikitext)) {
        console.log('Wiki página descartada (persona/desambiguación), buscando alternativa...');
        for (const result of searchResults) {
            if (result.title === pageTitle) continue;
            if (albumMatch(result.title, album)) {
                const nextUrl = `https://${lang}.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(result.title)}&prop=wikitext|text&format=json&origin=*`;
                const nextResp = await fetch(nextUrl);
                if (nextResp.ok) {
                    const nextData = await nextResp.json();
                    const nextWiki = nextData.parse?.wikitext?.['*'] || '';
                    if (!esPaginaDePersona(nextWiki) && !esDesambiguacion(nextWiki)) {
                        return await procesarPagina(nextWiki, nextData.parse?.text?.['*'] || '', artista, album, lang);
                    }
                }
            }
        }
        return null;
    }
    
    let fecha = null;
    let sello = null;
    let genero = null;
    
    return procesarPagina(wikitext, html, artista, album, lang);
}

async function procesarPagina(wikitext, html, artista, album, lang) {
    let fecha = null;
    let sello = null;
    let genero = null;
    
    const allMonths = {
        enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
        julio: '07', agosto: '08', septiembre: '09', octubre: '10', noviembre: '11', diciembre: '12',
        january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
        july: '07', august: '08', september: '09', october: '10', november: '11', december: '12'
    };
    
    function extraerFechaDeTexto(text) {
        if (!text || fecha) return;
        for (const [monthName, monthNum] of Object.entries(allMonths)) {
            let m = text.match(new RegExp(`(\\d{1,2})\\s+(?:de\\s+)?${monthName}\\s+(?:de\\s+)?(\\d{4})`, 'i'));
            if (m) { fecha = `${m[2]}-${monthNum}-${m[1].padStart(2, '0')}`; return; }
            m = text.match(new RegExp(`${monthName}\\s+(\\d{1,2}),?\\s*(\\d{4})`, 'i'));
            if (m) { fecha = `${m[2]}-${monthNum}-${m[1].padStart(2, '0')}`; return; }
        }
        const isoMatch = text.match(/(\d{4})-(\d{2})-(\d{2})/);
        if (isoMatch && !fecha) fecha = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    
    // === ESTRATEGIA 1: Buscar en wikitext (más confiable, estructura predecible) ===
    const launchMatch = wikitext.match(/\|\s*(?:lanzamiento|publication|release\s*date)\s*=\s*([^\n\}]{5,80})/i);
    if (launchMatch) {
        extraerFechaDeTexto(launchMatch[1]);
        console.log('Estrategia 1 (wikitext lanzamiento):', launchMatch[1].trim(), '→', fecha);
    }
    
    // === ESTRATEGIA 2: Buscar en HTML renderizado ===
    if (!fecha) {
        const cleanHtml = html
            .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
            .replace(/<ref[^>]*\/>/gi, '')
            .replace(/<table[^>]*class="[^"]*ambox[^"]*"[^>]*>[\s\S]*?<\/table>/gi, '')
            .replace(/<div[^>]*class="[^"]*ambox[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&#91;/g, '[')
            .replace(/&#93;/g, ']');
        
        const infoboxMatch = cleanHtml.match(/(?:lanzamiento|publicaci[oó]n)[^]*?(?=\||\n)/i);
        if (infoboxMatch) {
            extraerFechaDeTexto(infoboxMatch[0]);
            console.log('Estrategia 2 (HTML infobox):', infoboxMatch[0].substring(0, 80), '→', fecha);
        }
        
        if (!fecha) {
            const primerParrafo = cleanHtml.substring(0, 3000);
            extraerFechaDeTexto(primerParrafo);
            console.log('Estrategia 2b (HTML primer párrafo):', fecha);
        }
    }
    
    // === ESTRATEGIA 3: Buscar en wikitext limpiando templates ===
    if (!fecha) {
        const cleanWiki = wikitext
            .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
            .replace(/<ref[^>]*\/>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\{\{[^}]*\|([^{}]*)\}\}/g, '$1')
            .replace(/\{\{[^{}]*\}\}/g, '')
            .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
            .replace(/'''?/g, '');
        
        const releasedMatch = cleanWiki.match(/(?:lanzamiento|released|publicaci[oó]n|date|fecha)\s*[:=]\s*([^\n]{5,80})/i);
        if (releasedMatch) {
            extraerFechaDeTexto(releasedMatch[1]);
            console.log('Estrategia 3 (wikitext limpio):', releasedMatch[1].substring(0, 80), '→', fecha);
        }
    }
    
    // === SELLO ===
    const labelMatch = wikitext.match(/\|\s*(?:label|discografica|discográfica)\s*=\s*([\s\S]*?)(?=\n\s*\||\n\s*\})/i);
    if (labelMatch) {
        const sellos = [];
        const labelMatches = labelMatch[1].match(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g);
        if (labelMatches) {
            labelMatches.forEach(m => {
                const clean = m.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/, '$2').trim();
                if (clean && !sellos.includes(clean)) sellos.push(clean);
            });
        }
        if (sellos.length === 0) {
            labelMatch[1].split(/[\*\n]/).forEach(l => {
                const clean = l.replace(/\{\{[^}]*\}\}/g, '').trim();
                if (clean.length > 0 && clean.length < 50 && !sellos.includes(clean)) sellos.push(clean);
            });
        }
        if (sellos.length > 0) sello = sellos.join(' / ');
    }
    
    // === GÉNERO ===
    if (!genero) {
        const genreWikitext = wikitext.match(/\|\s*(?:genre|género)\s*=\s*([\s\S]*?)(?=\n\s*\||\n\s*\})/i);
        if (genreWikitext) {
            const generosEncontrados = [];
            const genreLinkRegex = /\[\[([^\]|]*\|)?([^\]]*)\]\]/g;
            let gm;
            while ((gm = genreLinkRegex.exec(genreWikitext[1])) !== null) {
                const g = gm[2].trim();
                if (g && !generosEncontrados.includes(g)) generosEncontrados.push(g);
            }
            if (generosEncontrados.length === 0) {
                genreWikitext[1].split(/[\*\n]/).forEach(l => {
                    const clean = l.replace(/\{\{[^}]*\}\}/g, '').trim();
                    if (clean.length > 0 && clean.length < 40 && !generosEncontrados.includes(clean)) generosEncontrados.push(clean);
                });
            }
            if (generosEncontrados.length > 0) genero = generosEncontrados.join(', ');
        }
    }
    
    if (!genero) {
        const generosConocidos = [
            'hard rock', 'heavy metal', 'glam metal', 'glam rock', 'pop rock', 'pop', 'rock',
            'blues rock', 'punk rock', 'alternative rock', 'indie rock', 'progressive rock',
            'psychedelic rock', 'folk rock', 'country rock', 'jazz rock', 'fusion', 'funk',
            'soul', 'r&b', 'disco', 'electronic', 'synth pop', 'new wave', 'post punk',
            'grunge', 'metal', 'death metal', 'black metal', 'thrash metal', 'power metal',
            'doom metal', 'stoner rock', 'ska', 'reggae', 'country', 'latin', 'salsa',
            'merengue', 'tango', 'cumbia', 'rock alternativo', 'rock and roll', 'rocksteady',
            'soft rock', 'arena rock', 'glam', 'hair metal', 'speed metal', 'nu metal',
            'industrial', 'gothic rock', 'emo', 'pop punk', 'reggaeton',
            'trip hop', 'downtempo', 'electronica', 'lounge', 'ambient', 'chillout',
            'hip hop', 'rap', 'r&b', 'soul', 'funk', 'disco', 'house', 'techno',
            'drum and bass', 'jungle', 'breakbeat', 'big beat', 'acid jazz'
        ];
        
        const textLower = html.toLowerCase();
        const genresFound = [];
        
        for (const g of generosConocidos) {
            if (textLower.includes(g)) {
                const capitalized = g.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
                if (!genresFound.includes(capitalized)) {
                    genresFound.push(capitalized);
                }
            }
        }
        
        if (genresFound.length > 0) {
            genero = genresFound.slice(0, 4).join(', ');
        }
    }
    
    return { fecha, sello, genero };
}

// ============================================
// MUSICBRAINZ API
// ============================================

async function buscarEnMusicBrainz(artista, album) {
    const query = `artist:${artista} AND release:${album}`;
    const url = `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(query)}&fmt=json&limit=5`;
    
    try {
        const response = await fetch(url, {
            headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
        });
        if (!response.ok) return null;
        
        const data = await response.json();
        if (!data['release-groups']?.length) return null;
        
        const albumLower = album.toLowerCase();
        const artistLower = artista.toLowerCase();
        
        // Buscar el mejor match: preferir álbumes oficiales sobre compilaciones
        let bestMatch = null;
        let bestScore = -1;
        
        for (const rg of data['release-groups']) {
            const titleLower = rg.title.toLowerCase();
            const rgArtist = rg['artist-credit']?.[0]?.name?.toLowerCase() || '';
            
            // Solo álbumes primarios (no compilaciones, no live, etc.)
            if (rg['primary-type'] !== 'Album') continue;
            if (rg['secondary-types']?.length > 0) continue;
            
            // Calcular score de coincidencia
            let score = 0;
            if (titleLower === albumLower) score += 100;
            else if (titleLower.includes(albumLower) || albumLower.includes(titleLower)) score += 50;
            else continue;
            
            if (rgArtist.includes(artistLower) || artistLower.includes(rgArtist)) score += 30;
            
            if (score > bestScore) {
                bestScore = score;
                bestMatch = rg;
            }
        }
        
        // Si no encontró album primario, tomar el primero con score alto
        if (!bestMatch) {
            for (const rg of data['release-groups']) {
                const titleLower = rg.title.toLowerCase();
                if (rg['primary-type'] !== 'Album') continue;
                if (titleLower === albumLower || titleLower.includes(albumLower) || albumLower.includes(titleLower)) {
                    bestMatch = rg;
                    break;
                }
            }
        }
        
        if (!bestMatch || !bestMatch['first-release-date']) return null;
        
        const dateStr = bestMatch['first-release-date'];
        let fecha = null;
        
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            fecha = dateStr;
        } else if (/^\d{4}-\d{2}$/.test(dateStr)) {
            fecha = `${dateStr}-01`;
        } else if (/^\d{4}$/.test(dateStr)) {
            fecha = `${dateStr}-01-01`;
        }
        
        // Extraer tags como género
        const generos = (bestMatch.tags || [])
            .filter(t => t.count > 0)
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map(t => t.name.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))
            .join(', ');
        
        console.log('MusicBrainz:', bestMatch.title, fecha, generos);
        
        return { fecha, genero: generos || null };
        
    } catch (e) {
        console.error('Error MusicBrainz:', e);
        return null;
    }
}

// ============================================
// DISCOGS API
// ============================================

function extraerIdDiscogs(url) {
    const matchRelease = url.match(/\/release\/(\d+)/);
    const matchMaster = url.match(/\/master\/(\d+)/);
    
    if (matchRelease) {
        return { tipo: 'release', id: matchRelease[1] };
    } else if (matchMaster) {
        return { tipo: 'master', id: matchMaster[1] };
    }
    return null;
}

// v0.9.45 — Discogs exige token para leer releases (401 sin él)
function discogsAuthQuery() {
    const t = localStorage.getItem('discogs_token') || '';
    return t ? `?token=${encodeURIComponent(t)}` : '';
}

async function fetchDiscogs(endpoint) {
    const url = `https://api.discogs.com${endpoint}${discogsAuthQuery()}`;
    const response = await fetch(url, {
        headers: { 'User-Agent': 'MisDiscosApp/1.0' }
    });
    if (!response.ok) throw new Error(`Discogs API error: ${response.status}`);
    return response.json();
}

// ============================================
// TRACKLIST (canciones) — prioridad:
//   1) Discogs (la edición exacta o búsqueda artista+álbum)
//   2) Wikipedia (es → en, sección "Track listing")
//   3) carga manual en el textarea del modal
// ============================================
async function tracklistDeDiscogs(datos) {
    const dToken = localStorage.getItem('discogs_token') || '';
    const pedir = (path) => fetch(`https://api.discogs.com/${path}${dToken ? '?token=' + dToken : ''}`, {
        headers: { 'User-Agent': 'MisDiscosApp/1.0' }
    });
    const aLineas = (tracklist) => (tracklist || [])
        .filter(t => t && t.title)
        .map(t => `${t.position ? t.position + '. ' : ''}${t.title}` +
            `${t.duration ? ' · ' + t.duration : ''}`)
        .slice(0, 40);
    const deData = (data) => {
        const lineas = aLineas(data && data.tracklist);
        return lineas.length >= 2 ? { lineas, fuente: 'Discogs' } : null;
    };

    // 1a) La edición guardada en el disco (link o id)
    let info = datos.discogsUrl ? extraerIdDiscogs(datos.discogsUrl) : null;
    if (!info && datos.discogsId) info = { tipo: 'release', id: String(datos.discogsId) };
    if (info) {
        try {
            const resp = await pedir(`${info.tipo === 'master' ? 'masters' : 'releases'}/${info.id}`);
            if (resp.ok) {
                const r = deData(await resp.json());
                if (r) return r;
            }
        } catch (e) { /* sin conexión: sigue con la búsqueda */ }
    }

    // 1b) Búsqueda por artista + álbum (solo si el título coincide)
    if (datos.artista && datos.album) {
        try {
            const p = new URLSearchParams({
                type: 'release', artist: datos.artista,
                release_title: datos.album, per_page: '5'
            });
            if (dToken) p.set('token', dToken);
            const resp = await fetch(`https://api.discogs.com/database/search?${p.toString()}`, {
                headers: { 'User-Agent': 'MisDiscosApp/1.0' }
            });
            if (resp.ok) {
                const data = await resp.json();
                const norm = s => (s || '').toLowerCase().normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
                const alb = norm(datos.album);
                const hit = (data.results || []).find(r => {
                    const partes = String(r.title || '').split(' - ');
                    const tit = norm(partes.length > 1 ? partes.slice(1).join(' - ') : r.title);
                    return tit && alb && (tit.includes(alb) || alb.includes(tit));
                });
                if (hit && /^\d+$/.test(String(hit.id))) {
                    const r2 = await pedir(`releases/${hit.id}`);
                    if (r2.ok) {
                        const r = deData(await r2.json());
                        if (r) return r;
                    }
                }
            }
        } catch (e) { /* sin conexión o rate limit */ }
    }
    return null;
}

async function tracklistDeWikipedia(datos) {
    if (!datos.artista && !datos.album) return null;
    const norm = s => (s || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const alb = norm(datos.album);
    const busquedas = [
        [datos.album, datos.artista].filter(Boolean).join(' '),
        `${datos.album || ''} (álbum) ${datos.artista || ''}`.trim()
    ];
    for (const q of busquedas) {
        for (const lang of ['es', 'en']) {
            try {
                const su = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json` +
                    `&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}` +
                    `&gsrlimit=3&redirects=1`;
                const sResp = await fetch(su);
                if (!sResp.ok) continue;
                const sData = await sResp.json();
                const pages = sData && sData.query && sData.query.pages;
                if (!pages) continue;
                for (const page of Object.values(pages)) {
                    const tit = norm(page.title);
                    const relacionado = !alb || alb.length < 4 || tit.includes(alb) ||
                        alb.includes(tit) || alb.split(' ').some(p => p.length >= 4 && tit.includes(p));
                    if (!relacionado) continue;
                    const pu = `https://${lang}.wikipedia.org/w/api.php?action=parse` +
                        `&format=json&origin=*&prop=text&page=${encodeURIComponent(page.title)}`;
                    const pResp = await fetch(pu);
                    if (!pResp.ok) continue;
                    const pData = await pResp.json();
                    const html = pData && pData.parse && pData.parse.text && pData.parse.text['*'];
                    if (!html) continue;
                    const lineas = extraerTracklistHTML(html);
                    if (lineas.length >= 3) return { lineas, fuente: `Wikipedia (${lang})` };
                }
            } catch (e) { /* pasa a la siguiente */ }
        }
    }
    return null;
}

// Extrae la sección "Track listing" / "Lista de canciones" del HTML de
// un artículo de Wikipedia hasta el próximo título de nivel igual o
// superior. Soporta las dos formas reales de Wikipedia: listas ol/ul y
// tablas (table.tracklist, con lados A/B del vinilo). Los títulos van
// envueltos en <div class="mw-heading">, así que se arranca desde ahí.
function extraerTracklistHTML(html) {
    try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const heads = Array.from(doc.querySelectorAll('h2,h3'));
        const h = heads.find(x => /track listing|lista de canciones|lista de temas|tracklist/i.test(x.textContent));
        if (!h) return [];
        const nivel = h.tagName === 'H2' ? 2 : 3;
        const inicio = (h.parentElement && h.parentElement.tagName === 'DIV' &&
            /mw-heading/.test(h.parentElement.className)) ? h.parentElement : h;
        const lineas = [];
        const aTexto = s => (s || '').replace(/\[\d{1,3}\]/g, '').replace(/\s+/g, ' ').trim();
        const esPos = s => /^([A-Za-z]{0,2}\d+[A-Za-z]?)\.?$/.test(s);
        let el = inicio.nextElementSibling;
        while (el) {
            // Próximo título (directo o envuelto en mw-heading)
            const hd = /^H[1-3]$/.test(el.tagName) ? el
                : (el.tagName === 'DIV' && /mw-heading/.test(el.className || '')
                    ? el.querySelector('h1,h2,h3') : null);
            if (hd && Number(hd.tagName[1]) <= nivel) break;
            // Párrafo de cierre (ej: "Notes") una vez cargadas pistas:
            // evita colar la lista de notas que viene después
            if (lineas.length && el.tagName === 'P') break;
            // Tablas (lados del vinilo, encabezados, duraciones)
            const tabla = /^TABLE$/.test(el.tagName) ? el : el.querySelector('table');
            if (tabla) {
                tabla.querySelectorAll('tr').forEach(tr => {
                    const celdas = Array.from(tr.querySelectorAll('th,td')).map(c => aTexto(c.textContent));
                    if (celdas.length < 2) return;
                    // Fila de encabezado (No. / Title / Length...)
                    if (/^(no\.?|#|n\.?°|n\.?º|pista|track|title|título)$/i.test(celdas[0])) return;
                    let pos = '', tit, dur = '';
                    if (esPos(celdas[0])) { pos = celdas[0].replace(/\.$/, ''); tit = celdas[1]; }
                    else { tit = celdas[0]; }
                    const ult = celdas[celdas.length - 1];
                    if (ult !== tit && /^\d{1,2}:\d{2}/.test(ult)) dur = ult;
                    tit = (tit || '').replace(/^"+|"+$/g, '');
                    if (tit && tit.length < 200) {
                        lineas.push((pos ? pos + '. ' : '') + tit + (dur ? ' · ' + dur : ''));
                    }
                });
            }
            // Listas ol/ul (algunos artículos usan listas en vez de tabla)
            const lista = /^OL$|^UL$/.test(el.tagName) ? el : el.querySelector('ol,ul');
            if (lista) {
                lista.querySelectorAll('li').forEach(li => {
                    const t = aTexto(li.textContent);
                    if (t && t.length < 200) lineas.push(t);
                });
            }
            el = el.nextElementSibling;
        }
        return lineas.slice(0, 40);
    } catch (e) { return []; }
}

async function buscarEnDiscogs(url) {
    const info = extraerIdDiscogs(url);
    if (!info) {
        alert('Link de Discogs no válido. Debe contener /release/ o /master/');
        return null;
    }
    
    try {
        let data;
        
        if (info.tipo === 'release') {
            data = await fetchDiscogs(`/releases/${info.id}`);
        } else {
            data = await fetchDiscogs(`/masters/${info.id}`);
        }
        
        const artistaNombre = data.artists?.map(a => a.name).join(', ') || '';
        const albumNombre = data.title || '';
        console.log('Discogs date_released:', data.date_released, '| year:', data.year);
        const fechaRelease = data.year ? `${data.year}-01-01` : '';
        
        // Obtener género de Discogs
        const generos = data.genres || [];
        const estilos = data.styles || [];
        const generoDiscogs = [...generos, ...estilos].join(', ');
        
        // Obtener tapa de Discogs (imagen primaria)
        let tapaDiscogs = null;
        let tapaUrlDiscogs = null;
        if (data.images && data.images.length > 0) {
            const imgPrincipal = data.images.find(img => img.type === 'primary') || data.images[0];
            tapaUrlDiscogs = imgPrincipal.uri;
            tapaDiscogs = await descargarTapa(imgPrincipal.uri);
        }
        
        // Buscar datos en Wikipedia (fecha, sello, género)
        let datosWiki = { fecha: null, sello: null, genero: null };
        if (artistaNombre && albumNombre) {
            datosWiki = await buscarFechaWikipedia(artistaNombre, albumNombre);
        }
        
        // Extraer fecha de fabricación de las notas de Discogs (glass master date)
        let fechaFabricacion = null;
        let discogsNotes = data.notes || '';
        
        // Si no vienen las notas de la API, intentar obtener la página vía proxy
        if (!discogsNotes && info.tipo === 'release') {
            try {
                const pageUrl = `https://www.discogs.com/release/${info.id}`;
                const proxyResp = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(pageUrl)}`);
                const pageHtml = await proxyResp.text();
                const notesSection = pageHtml.match(/Notes[\s\S]{0,200}<\/h4>([\s\S]{0,2000}?)<(?:div|table|section)/i);
                if (notesSection) {
                    discogsNotes = notesSection[1].replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
                }
            } catch (e) { /* fallback silencioso */ }
        }
        
        if (discogsNotes) {
            const glassMatch = discogsNotes.match(/glass\s*master\s*date:\s*(\w+\s+\d{1,2},?\s*\d{4})/i);
            if (glassMatch) {
                const parsed = new Date(glassMatch[1]);
                if (!isNaN(parsed.getTime())) {
                    fechaFabricacion = parsed.getFullYear().toString();
                }
            }
        }
        
        const disco = {
            artista: artistaNombre,
            album: albumNombre,
            fecha: datosWiki.fecha || fechaRelease,
            anioEdicion: fechaFabricacion || data.year?.toString() || '',
            formato: 'vinilo',
            formatoDetalle: '',
            sello: datosWiki.sello || data.labels?.[0]?.name || '',
            genero: datosWiki.genero || generoDiscogs,
            runout: '',
            catalogo: data.labels?.[0]?.catno || '',
            barcode: '',
            sidMastering: '',
            sidMould: '',
            notas: discogsNotes || '',
            discogsUrl: url,
            discogsId: info.id,
            tapaUrl: tapaUrlDiscogs || '',
            tapa: tapaDiscogs || ''
        };
        
        // Extraer identifiers
        if (data.identifiers) {
            for (const id of data.identifiers) {
                const type = (id.type || '').toLowerCase();
                if (type.includes('matrix') || type.includes('runout')) {
                    if (id.value && !disco.runout) disco.runout = id.value;
                } else if (type.includes('barcode')) {
                    if (id.value && !disco.barcode) disco.barcode = id.value;
                } else if (type.includes('catalog')) {
                    if (id.value && !disco.catalogo) disco.catalogo = id.value;
                } else if (type.includes('mastering sid')) {
                    if (id.value && !disco.sidMastering) disco.sidMastering = id.value;
                } else if (type.includes('mould sid')) {
                    if (id.value && !disco.sidMould) disco.sidMould = id.value;
                }
            }
        }
        
        // Detectar formato y detalle (ej: "2 x Vinyl, LP, Album")
        let formatoDetalle = '';
        if (data.formats?.[0]) {
            const fmt = data.formats[0];
            const qty = fmt.qty || '1';
            const name = fmt.name || '';
            const descs = fmt.descriptions || [];
            formatoDetalle = [`${qty} x ${name}`, ...descs].join(', ');
            
            const formatName = name.toLowerCase();
            if (formatName.includes('cd')) disco.formato = 'cd';
            else if (formatName.includes('cassette')) disco.formato = 'cassette';
            else if (formatName.includes('vinyl') || formatName.includes('vinilo')) disco.formato = 'vinilo';
        }
        disco.formatoDetalle = formatoDetalle;
        
        return disco;
        
    } catch (error) {
        console.error('Error en Discogs:', error);
        if (/401/.test(error.message)) {
            alert('Discogs pide el token para leer el disco. Guardalo en Ajustes (token de Discogs) y volvé a intentar.');
        } else if (/429/.test(error.message)) {
            alert('Discogs limitó las consultas. Esperá un minuto y volvé a intentar.');
        } else {
            alert('Error al buscar el disco. Verificá el link.');
        }
        return null;
    }
}

// ============================================
// RENDERIZADO
// ============================================

function renderAniversarios() {
    const discosConDias = discos.map(disco => ({
        ...disco,
        dias: getDiasHastaAniversario(disco.fecha)
    })).sort((a, b) => a.dias - b.dias);
    
    if (discosConDias.length === 0) {
        elements.listaAniversarios.innerHTML = '<p class="empty-message">No tenés discos cargados todavía.</p>';
        return;
    }
    
    elements.listaAniversarios.innerHTML = discosConDias.map(disco => {
        const anniversaryYear = getAnniversaryYear(disco.fecha);
        let claseCard = '';
        let claseDias = 'lejano';
        let textoDias = `${disco.dias} días`;
        
        if (disco.dias === 0) {
            claseCard = 'hoy';
            claseDias = 'hoy';
            textoDias = '¡HOY!';
        } else if (disco.dias === 1) {
            claseCard = 'manana';
            claseDias = 'proximo';
            textoDias = '¡MAÑANA!';
        } else if (disco.dias <= 7) {
            claseDias = 'proximo';
        }
        
        return `
            <div class="anniversary-card ${claseCard}">
                <div class="anniversary-header">
                    ${disco.tapa ? `<img class="anniversary-tapa" src="${disco.tapa}" alt="Tapa">` : ''}
                    <div class="anniversary-title">
                        <h3>${titleCase(disco.album)}</h3>
                    </div>
                    <span class="dias-badge ${claseDias}">${textoDias}</span>
                </div>
                <div class="anniversary-details">
                    <span class="artista">${titleCase(disco.artista)}</span> · 
                    ${anniversaryYear}° aniversario · 
                    ${fechaCorta(disco)}${disco.fecha && disco.fecha.endsWith('-01-01') ? ' <span class="fecha-badge-alert" title="Fecha no verificada — solo año conocido">⚠</span>' : ''}
                    ${disco.sello ? ` · ${disco.sello}` : ''}
                    ${disco.formatoDetalle ? ` · ${disco.formatoDetalle}` : ''}
                </div>
                ${disco.genero ? `<div class="anniversary-genre">${disco.genero}</div>` : ''}
                ${disco.notas ? `<div class="anniversary-note">"${disco.notas}"</div>` : ''}
            </div>
        `;
    }).join('');
}

function precioColumna(disco) {
    const usd = parseFloat(disco.precioUsd);
    if (!usd) return '';
    const blue = cotizacionBlue || parseFloat(disco.cotizacionBlue);
    const ars = blue ? `<span class="precio-ars">$${Math.round(usd * blue).toLocaleString('es-AR')} ARS</span>` : '';
    return `<div class="disco-precio">
        <span class="precio-usd">$${usd.toLocaleString('es-AR', { minimumFractionDigits: 2 })} USD</span>${ars}
    </div>`;
}

// Valor numérico del precio propio (USD); null si el disco no tiene precio
function precioValor(d) {
    const v = parseFloat(d && d.precioUsd);
    return isNaN(v) ? null : v;
}

function renderColeccion(filtro) {
    if (filtro) currentFilter = filtro;
    let discosFiltrados = [...discos];

    const vinilos = discos.filter(d => d.formato === 'vinilo').length;
    const cds = discos.filter(d => d.formato === 'cd').length;
    const countEl = document.getElementById('disc-count');
    if (countEl) {
        const parts = [];
        if (vinilos) parts.push(`${vinilos} vinilo${vinilos !== 1 ? 's' : ''}`);
        if (cds) parts.push(`${cds} CD${cds !== 1 ? 's' : ''}`);
        countEl.textContent = parts.join(' · ');
    }
    const ventaBtn = document.querySelector('.filter-btn[data-filter="venta"]');
    if (ventaBtn) {
        const n = discos.filter(d => d.enVenta && !d.vendido).length;
        ventaBtn.textContent = n ? `En venta (${n})` : 'En venta';
    }

    if (currentFilter === 'venta') {
        discosFiltrados = discosFiltrados.filter(d => d.enVenta && !d.vendido);
    } else if (currentFilter !== 'todos') {
        discosFiltrados = discosFiltrados.filter(d => d.formato === currentFilter);
    }

    if (currentSearch) {
        const term = currentSearch.toLowerCase();
        discosFiltrados = discosFiltrados.filter(d =>
            d.artista.toLowerCase().includes(term) ||
            d.album.toLowerCase().includes(term)
        );
    }

    switch (currentSort) {
        case 'aniversario':
            discosFiltrados.sort((a, b) => getDiasHastaAniversario(a.fecha) - getDiasHastaAniversario(b.fecha));
            break;
        case 'reciente':
            discosFiltrados.reverse();
            break;
        case 'banda':
            discosFiltrados.sort((a, b) => a.artista.localeCompare(b.artista, 'es'));
            break;
        case 'album':
            discosFiltrados.sort((a, b) => a.album.localeCompare(b.album, 'es'));
            break;
        case 'anio':
            discosFiltrados.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
            break;
        case 'precio-asc':
        case 'precio-desc': {
            // Precio propio (USD): los discos sin precio quedan al final
            // en ambos sentidos, para no mezclarlos con los que tienen
            const asc = currentSort === 'precio-asc';
            discosFiltrados.sort((a, b) => {
                const pa = precioValor(a), pb = precioValor(b);
                if (pa === null && pb === null) return 0;
                if (pa === null) return 1;
                if (pb === null) return -1;
                return asc ? pa - pb : pb - pa;
            });
            break;
        }
    }
    
    if (discosFiltrados.length === 0) {
        elements.listaColeccion.innerHTML = '<p class="empty-message">Vacío... ¿Empezamos?</p>';
        return;
    }
    
    elements.listaColeccion.innerHTML = discosFiltrados.map(disco => {
        const anniversaryYear = getAnniversaryYear(disco.fecha);
        const fechaStr = fechaCorta(disco);
        const fechaUnreliable = disco.fecha && disco.fecha.endsWith('-01-01');
        const parts = [];
        if (fechaStr) parts.push(fechaStr + (fechaUnreliable ? ' <span class="fecha-badge-alert" title="Fecha no verificada — solo año conocido">⚠</span>' : ''));
        if (disco.anioEdicion) parts.push(edicionCorta(disco));
        if (disco.sello) parts.push(disco.sello);
        if (disco.genero) parts.push(disco.genero);
        if (disco.formatoDetalle) parts.push(disco.formatoDetalle);

        return `
            <div class="disco-card" data-id="${disco.id}" onclick="editarDisco('${disco.id}')">
                ${disco.tapa ? `<img class="disco-tapa-mini" src="${disco.tapa}" alt="Tapa" loading="lazy">` : '<div class="disco-tapa-mini disco-tapa-placeholder">🎵</div>'}
                <div class="disco-info">
                    <div class="disco-title-row">
                        <h3>${titleCase(disco.album)}</h3>
                        ${disco.canciones ? `<button style="flex-shrink:0;border:1px solid #e6b800;color:#e6b800;background:rgba(230,184,0,0.10);font-size:0.6rem;font-weight:700;padding:2px 7px;border-radius:999px;cursor:pointer;letter-spacing:0.03em;white-space:nowrap" onclick="event.stopPropagation(); verCanciones('${disco.id}')" title="Ver tracklist">📋 Tracklist</button>` : ''}
                        <span class="formato-badge ${disco.formato}">${disco.formato}</span>
                    </div>
                    <div class="artista">${titleCase(disco.artista)}</div>
                    <div class="fecha">${parts.join(' · ')}</div>
                    <div class="disco-badges">
                        ${disco.estadoTapa ? `<span class="mini-badge tapa-badge">Tapa: ${disco.estadoTapa}</span>` : ''}
                        ${disco.estado ? `<span class="mini-badge estado-badge ${getEstadoClass(disco.estado)}">${disco.estado}</span>` : ''}
                        ${disco.tieneInsert === 'si' ? '<span class="mini-badge insert-badge">INS</span>' : ''}
                        ${disco.vendido
                            ? '<span class="mini-badge" style="background:#e53935;color:#fff">VENDIDO</span>'
                            : (disco.enVenta ? '<span class="mini-badge venta-badge">EN VENTA</span>' : '')}
                        ${disco.catalogo ? `<span class="mini-badge cat-badge">${disco.catalogo}</span>` : ''}
                    </div>
                </div>
                ${precioColumna(disco)}
                <button class="disco-delete-btn" onclick="event.stopPropagation(); eliminarDisco('${disco.id}')" title="Eliminar">✕</button>
            </div>
        `;
    }).join('');
}

function renderAll() {
    renderAniversarios();
    renderColeccion();
}

// ============================================
// ACCIONES
// ============================================

function agregarDisco(disco) {
    // Verificar si ya existe
    if (discoExiste(disco.album, disco.artista, disco.formato)) {
        const existente = discos.find(d =>
            d.album.toLowerCase() === disco.album.toLowerCase() &&
            d.artista.toLowerCase() === disco.artista.toLowerCase() &&
            (d.formato || '').toLowerCase() === (disco.formato || '').toLowerCase()
        );
        alert(`"${disco.album}" de ${disco.artista} en formato ${disco.formato} ya está en tu colección.\n\nSe abre la colección mostrando ese disco.`);
        // Mostrar el disco: limpiar filtro y búsqueda que pueden ocultarlo
        currentSearch = '';
        const searchEl = document.getElementById('buscar-coleccion');
        if (searchEl) searchEl.value = '';
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        const todosBtn = document.querySelector('.filter-btn[data-filter="todos"]');
        if (todosBtn) todosBtn.classList.add('active');
        currentFilter = 'todos';
        currentSort = 'banda';
        document.querySelectorAll('.sort-btn').forEach(b => b.classList.toggle('active', b.dataset.sort === 'banda'));
        renderColeccion();
        navegarA('screen-coleccion');
        // Resaltar la tarjeta unos segundos
        if (existente) {
            setTimeout(() => {
                const card = document.querySelector(`.disco-card[data-id="${existente.id}"]`);
                if (card) {
                    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    card.classList.add('disco-duplicado-resaltado');
                    setTimeout(() => card.classList.remove('disco-duplicado-resaltado'), 4000);
                }
            }, 100);
        }
        return false;
    }
    
    disco.id = generarId();
    disco.fechaAgregado = new Date().toISOString();
    // v0.9.43 — marca de última edición: en el merge gana el más nuevo
    disco.updatedAt = new Date().toISOString();
    discos.push(disco);
    guardarDiscos();
    renderAll();
    return true;
}

function eliminarDisco(id) {
    if (!confirm('¿Eliminar este disco de tu colección?')) return;
    dbDeleteTapa(id);
    addDeletedId(id);
    discos = discos.filter(d => d.id !== id);
    guardarDiscos();
    renderAll();
}

function editarDisco(id) {
    const disco = discos.find(d => d.id === id);
    if (!disco) return;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <h3>Editar disco</h3>
                <button class="modal-close" id="modal-close">&times;</button>
            </div>
            <div class="modal-body">
                <div class="tapa-preview-modal" id="edit-tapa-container">
                    ${disco.tapa ? `<img id="edit-tapa-img" src="${disco.tapa}" alt="Tapa">` : '<div class="tapa-placeholder" style="width:100%;height:140px"><span class="tapa-icon">📷</span><p>Sin tapa</p></div>'}
                </div>
                <div class="tapa-buttons" style="justify-content:center;margin-bottom:12px;flex-wrap:wrap;gap:6px">
                    <label class="btn-secondary tapa-btn">
                        📁 Cambiar tapa
                        <input type="file" id="edit-tapa-file" accept="image/*" hidden>
                    </label>
                    <button type="button" class="btn-secondary tapa-btn" id="edit-tapa-camera">📸 Tomar foto</button>
                    ${disco.discogsUrl ? '<button type="button" class="btn-secondary tapa-btn" id="edit-tapa-fetch">⬇ Descargar</button>' : ''}
                    ${disco.tapa ? '<button type="button" class="btn-secondary tapa-btn" id="edit-tapa-remove">✕ Quitar</button>' : ''}
                </div>
                <div class="form-group">
                    <label>Artista / Banda</label>
                    <input type="text" id="edit-artista" value="${disco.artista}">
                </div>
                <div class="form-group">
                    <label>Álbum / Disco</label>
                    <input type="text" id="edit-album" value="${disco.album}">
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Fecha de lanzamiento</label>
                        <div class="fecha-input-row">
                            <input type="date" id="edit-fecha" value="${disco.fecha}">
                            ${disco.fecha && disco.fecha.endsWith('-01-01') ? '<span class="fecha-alert" title="Fecha no verificada — solo año conocido">⚠</span>' : ''}
                        </div>
                    </div>
                    <div class="form-group">
                        <label>Año de edición</label>
                        <input type="number" id="edit-anio-edicion" value="${disco.anioEdicion || ''}" placeholder="Ej: 1982" min="1900" max="2099">
                    </div>
                    <div class="form-group">
                        <label>Fechas aprox.</label>
                        <label class="check-row"><input type="checkbox" id="edit-fecha-aprox" ${disco.fechaAprox ? 'checked' : ''}> Lanz.</label>
                        <label class="check-row"><input type="checkbox" id="edit-edicion-aprox" ${disco.edicionAprox ? 'checked' : ''}> Edic.</label>
                        <button type="button" class="btn-secondary" id="edit-investigar" style="font-size:0.75rem;margin-top:4px">🔎 + investigación de mi edición</button>
                    </div>
                    <div class="form-group">
                        <label>Formato</label>
                        <select id="edit-formato">
                            <option value="vinilo" ${disco.formato === 'vinilo' ? 'selected' : ''}>Vinilo</option>
                            <option value="cd" ${disco.formato === 'cd' ? 'selected' : ''}>CD</option>
                            <option value="cassette" ${disco.formato === 'cassette' ? 'selected' : ''}>Cassette</option>
                            <option value="otro" ${disco.formato === 'otro' ? 'selected' : ''}>Otro</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>Ejemplares / Detalle</label>
                        <input type="text" id="edit-formato-detalle" value="${disco.formatoDetalle || ''}" placeholder="2 x Vinyl, LP">
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Sello discográfico</label>
                        <input type="text" id="edit-sello" value="${disco.sello || ''}">
                    </div>
                    <div class="form-group">
                        <label>Género</label>
                        <input type="text" id="edit-genero" value="${disco.genero || ''}">
                    </div>
                </div>
                <div class="form-group">
                    <label>Estado (Goldmine)</label>
                    <select id="edit-estado">
                        <option value="" ${!disco.estado ? 'selected' : ''}>Sin calificar</option>
                        <option value="M" ${disco.estado === 'M' ? 'selected' : ''}>M - Mint</option>
                        <option value="NM" ${disco.estado === 'NM' ? 'selected' : ''}>NM - Near Mint</option>
                        <option value="NM-" ${disco.estado === 'NM-' ? 'selected' : ''}>NM- - Near Mint Minus</option>
                        <option value="EX+" ${disco.estado === 'EX+' ? 'selected' : ''}>EX+ - Excellent Plus</option>
                        <option value="EX" ${disco.estado === 'EX' ? 'selected' : ''}>EX - Excellent</option>
                        <option value="EX-" ${disco.estado === 'EX-' ? 'selected' : ''}>EX- - Excellent Minus</option>
                        <option value="VG+" ${disco.estado === 'VG+' ? 'selected' : ''}>VG+ - Very Good Plus</option>
                        <option value="VG" ${disco.estado === 'VG' ? 'selected' : ''}>VG - Very Good</option>
                        <option value="VG-" ${disco.estado === 'VG-' ? 'selected' : ''}>VG- - Very Good Minus</option>
                        <option value="G+" ${disco.estado === 'G+' ? 'selected' : ''}>G+ - Good Plus</option>
                        <option value="G" ${disco.estado === 'G' ? 'selected' : ''}>G - Good</option>
                        <option value="G-" ${disco.estado === 'G-' ? 'selected' : ''}>G- - Good Minus</option>
                        <option value="F" ${disco.estado === 'F' ? 'selected' : ''}>F - Fair</option>
                        <option value="P" ${disco.estado === 'P' ? 'selected' : ''}>P - Poor</option>
                        <option value="X" ${disco.estado === 'X' ? 'selected' : ''}>X - Junk</option>
                    </select>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Tapa</label>
                        <select id="edit-estado-tapa">
                            <option value="" ${!disco.estadoTapa ? 'selected' : ''}>Sin calificar</option>
                            <option value="M" ${disco.estadoTapa === 'M' ? 'selected' : ''}>M - Mint</option>
                            <option value="NM" ${disco.estadoTapa === 'NM' ? 'selected' : ''}>NM - Near Mint</option>
                            <option value="EX" ${disco.estadoTapa === 'EX' ? 'selected' : ''}>EX - Excelente</option>
                            <option value="VG" ${disco.estadoTapa === 'VG' ? 'selected' : ''}>VG - Buen estado</option>
                            <option value="G" ${disco.estadoTapa === 'G' ? 'selected' : ''}>G - Desgaste</option>
                            <option value="F" ${disco.estadoTapa === 'F' ? 'selected' : ''}>F - Muy deteriorada</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label>¿Tiene insert?</label>
                        <select id="edit-tiene-insert">
                            <option value="no" ${disco.tieneInsert !== 'si' ? 'selected' : ''}>No</option>
                            <option value="si" ${disco.tieneInsert === 'si' ? 'selected' : ''}>Sí</option>
                        </select>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label class="check-row"><input type="checkbox" id="edit-en-venta" ${disco.enVenta ? 'checked' : ''}> En venta</label>
                    </div>
                    <div class="form-group">
                        <label class="check-row"><input type="checkbox" id="edit-vendido" ${disco.vendido ? 'checked' : ''}> Vendido</label>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label class="check-row"><input type="checkbox" id="edit-cat-visible" ${disco.catOculto ? '' : 'checked'}> Visible en catálogo</label>
                    </div>
                </div>
                <div class="form-group">
                    <label>Notas / Dato curioso</label>
                    <textarea id="edit-notas">${disco.notas || ''}</textarea>
                </div>
                <div class="form-section-label">Canciones (tracklist)</div>
                <div class="form-group">
                    <textarea id="edit-canciones" rows="6" placeholder="Una canción por línea. Ej: A1. Tema · 3:22">${disco.canciones || ''}</textarea>
                    <small id="canciones-estado">Traé la lista de Discogs o Wikipedia, o cargala a mano.</small>
                </div>
                <div class="tapa-buttons" style="justify-content:flex-start;margin-bottom:12px;flex-wrap:wrap;gap:8px">
                    <button type="button" class="btn-secondary tapa-btn" id="edit-traer-canciones">🎵 Traer tracklist</button>
                    <label class="check-row"><input type="checkbox" id="edit-mostrar-canciones" ${disco.mostrarCanciones !== false ? 'checked' : ''}> Mostrar en el catálogo</label>
                </div>
                <div class="form-section-label">Datos de edición (Discogs)</div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Matrix / Runout</label>
                        <input type="text" id="edit-runout" value="${disco.runout || ''}">
                    </div>
                    <div class="form-group">
                        <label>Nº de catálogo</label>
                        <input type="text" id="edit-catalogo" value="${disco.catalogo || ''}">
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>Barcode</label>
                        <input type="text" id="edit-barcode" value="${disco.barcode || ''}">
                    </div>
                    <div class="form-group">
                        <label>Link Discogs</label>
                        <div class="fecha-input-row">
                            <input type="text" id="edit-discogs-url" value="${disco.discogsUrl || ''}">
                            ${!disco.discogsUrl ? '<button type="button" class="btn-secondary" id="edit-buscar-edicion" title="Buscar esta edición en Discogs">🔍</button>' : ''}
                        </div>
                    </div>
                </div>
                <div class="form-group">
                    <label>Link de Spotify (opcional)</label>
                    <input type="text" id="edit-spotify-url" value="${disco.spotifyUrl || ''}" placeholder="https://open.spotify.com/album/...">
                    <small>Para el botón "▶ Escuchar" del catálogo. Si lo dejás vacío, se busca solo con artista + álbum.</small>
                </div>
                <div class="form-group">
                    <label>Link de YouTube (opcional)</label>
                    <input type="text" id="edit-youtube-url" value="${disco.youtubeUrl || ''}" placeholder="https://www.youtube.com/watch?v=...">
                    <small>Para el botón "▶ Ver en YouTube" del catálogo. Si lo dejás vacío, se busca solo con artista + álbum.</small>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label class="check-row"><input type="checkbox" id="edit-mostrar-spotify" ${disco.mostrarSpotify !== false ? 'checked' : ''}> Mostrar botón Spotify</label>
                    </div>
                    <div class="form-group">
                        <label class="check-row"><input type="checkbox" id="edit-mostrar-youtube" ${disco.mostrarYouTube ? 'checked' : ''}> Mostrar botón YouTube</label>
                    </div>
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label>IFPI mastering (CD)</label>
                        <input type="text" id="edit-sid-mastering" value="${disco.sidMastering || ''}">
                    </div>
                    <div class="form-group">
                        <label>IFPI molde (CD)</label>
                        <input type="text" id="edit-sid-mould" value="${disco.sidMould || ''}">
                    </div>
                </div>
                <div class="form-section-label">Precio</div>
                <div class="form-row-3">
                    <div class="form-group">
                        <label>Precio (USD)</label>
                        <input type="number" id="edit-precio-usd" step="0.01" min="0" value="${disco.precioUsd || ''}" oninput="calcularPrecioArsModal(this)">
                    </div>
                    <div class="form-group">
                        <label>Dólar blue compra</label>
                        <div class="dolar-display" id="edit-dolar-display" style="overflow:visible;white-space:nowrap">${cotizacionBlue ? '$' + cotizacionBlue.toLocaleString('es-AR') : (disco.cotizacionBlue ? '$' + Number(disco.cotizacionBlue).toLocaleString('es-AR') : 'Cargando...')}</div>
                    </div>
                    <div class="form-group">
                        <label>Equivalente en ARS</label>
                        <div class="dolar-display ars" id="edit-precio-ars-display">${(disco.precioUsd && (cotizacionBlue || disco.cotizacionBlue)) ? '$' + (disco.precioUsd * (cotizacionBlue || disco.cotizacionBlue)).toLocaleString('es-AR', {maximumFractionDigits: 0}) : '—'}</div>
                    </div>
                </div>
                <div class="form-group">
                    <label>Reseña personal</label>
                    <textarea id="edit-resena" placeholder="Tu opinión sobre el disco...">${disco.resena || ''}</textarea>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" id="modal-cancel">Cancelar</button>
                <button class="btn-primary" id="modal-save">Guardar cambios</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#modal-close').addEventListener('click', () => modal.remove());
    modal.querySelector('#modal-cancel').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });

    // "En venta" y "Vendido" son mutuamente excluyentes:
    // un disco vendido deja de estar en venta (y sale del filtro "En venta")
    const chkEnVenta = modal.querySelector('#edit-en-venta');
    const chkVendido = modal.querySelector('#edit-vendido');
    if (chkEnVenta && chkVendido) {
        chkEnVenta.addEventListener('change', () => { if (chkEnVenta.checked) chkVendido.checked = false; });
        chkVendido.addEventListener('change', () => { if (chkVendido.checked) chkEnVenta.checked = false; });
    }

    const modalSaveBtn = modal.querySelector('#modal-save');
    const modalRequired = ['#edit-artista', '#edit-album', '#edit-fecha'].map(s => modal.querySelector(s));
    const updateModalGlow = () => modalSaveBtn.classList.toggle('btn-glow',
        modalRequired.every(el => el && el.value.trim()));
    modalRequired.forEach(el => el && el.addEventListener('input', updateModalGlow));
    updateModalGlow();

    let editTapaUrl = disco.tapa || null;

    const editTapaFile = modal.querySelector('#edit-tapa-file');
    if (editTapaFile) {
        editTapaFile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file || !file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = async (ev) => {
                editTapaUrl = await resizeImage(ev.target.result);
                const container = modal.querySelector('#edit-tapa-container');
                container.innerHTML = `<img id="edit-tapa-img" src="${editTapaUrl}" alt="Tapa">`;
            };
            reader.readAsDataURL(file);
        });
    }

    const editTapaRemove = modal.querySelector('#edit-tapa-remove');
    if (editTapaRemove) {
        editTapaRemove.addEventListener('click', () => {
            editTapaUrl = null;
            dbDeleteTapa(disco.id);
            const container = modal.querySelector('#edit-tapa-container');
            container.innerHTML = '<div class="tapa-placeholder" style="width:100%;height:140px"><span class="tapa-icon">📷</span><p>Sin tapa</p></div>';
        });
    }

    const editBuscarEdicion = modal.querySelector('#edit-buscar-edicion');
    if (editBuscarEdicion) {
        editBuscarEdicion.addEventListener('click', () => {
            const searchArtist = document.getElementById('discogs-search-artist');
            const searchAlbum = document.getElementById('discogs-search-album');
            searchArtist.value = disco.artista || '';
            searchAlbum.value = disco.album || '';
            searchArtist.dispatchEvent(new Event('input', { bubbles: true }));
            searchAlbum.dispatchEvent(new Event('input', { bubbles: true }));
            modal.remove();
            navegarA('screen-agregar');
            document.getElementById('discogs-search-box').open = true;
            document.getElementById('discogs-search-box').scrollIntoView({ behavior: 'smooth', block: 'start' });
            document.getElementById('discogs-search-value').focus();
        });
    }

    const editInvestigar = modal.querySelector('#edit-investigar');
    if (editInvestigar) {
        editInvestigar.addEventListener('click', () => {
            const mv = s => (modal.querySelector(s)?.value || '').trim();
            investigarEdicion({
                artista: mv('#edit-artista'), album: mv('#edit-album'),
                sello: mv('#edit-sello'), catalogo: mv('#edit-catalogo'),
                barcode: mv('#edit-barcode'), runout: mv('#edit-runout'),
                sidMastering: mv('#edit-sid-mastering'), sidMould: mv('#edit-sid-mould'),
                anioEdicion: mv('#edit-anio-edicion')
            }, editInvestigar);
        });
    }

    const editTapaCamera = modal.querySelector('#edit-tapa-camera');
    if (editTapaCamera) {
        editTapaCamera.addEventListener('click', () => {
            abrirWebcam((dataUrl) => {
                editTapaUrl = dataUrl;
                const container = modal.querySelector('#edit-tapa-container');
                container.innerHTML = `<img id="edit-tapa-img" src="${dataUrl}" alt="Tapa">`;
            });
        });
    }

    const editTapaFetch = modal.querySelector('#edit-tapa-fetch');
    if (editTapaFetch) {
        editTapaFetch.addEventListener('click', async () => {
            if (!disco.discogsUrl) return;
            editTapaFetch.textContent = '⏳ Buscando...';
            editTapaFetch.disabled = true;
            try {
                const info = extraerIdDiscogs(disco.discogsUrl);
                if (!info) throw new Error('URL inválida');
                const typePath = info.tipo === 'master' ? 'masters' : 'releases';
                let resp = await fetch(`https://api.discogs.com/${typePath}/${info.id}${discogsAuthQuery()}`, {
                    headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
                });
                if (resp.status === 429) throw new Error('Rate limit — esperá un minuto');
                if (!resp.ok) throw new Error(`Discogs HTTP ${resp.status}`);
                let data = await resp.json();
                // Si no tiene imágenes y es release, intentar con el master
                if ((!data.images || data.images.length === 0) && data.master_id) {
                    const mResp = await fetch(`https://api.discogs.com/masters/${data.master_id}${discogsAuthQuery()}`, {
                        headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
                    });
                    if (mResp.ok) data = await mResp.json();
                }
                if (data.images && data.images.length > 0) {
                    const img = data.images.find(i => i.type === 'primary') || data.images[0];
                    disco.tapaUrl = img.uri;
                    const tapaUrl = await descargarTapa(img.uri);
                    if (tapaUrl) {
                        editTapaUrl = tapaUrl;
                        const container = modal.querySelector('#edit-tapa-container');
                        container.innerHTML = `<img id="edit-tapa-img" src="${tapaUrl}" alt="Tapa">`;
                    } else {
                        throw new Error('No se pudo descargar la imagen');
                    }
                } else {
                    throw new Error('Sin imágenes en Discogs');
                }
            } catch (e) {
                console.error('Error descargando tapa:', e);
                editTapaFetch.textContent = '❌ Error';
                setTimeout(() => { editTapaFetch.textContent = '⬇ Descargar'; editTapaFetch.disabled = false; }, 2000);
                return;
            }
            editTapaFetch.textContent = '✅ OK';
            editTapaFetch.disabled = false;
        });
    }

    // Tracklist: prioridad Discogs -> Wikipedia -> manual
    const btnTraerCanciones = modal.querySelector('#edit-traer-canciones');
    if (btnTraerCanciones) {
        btnTraerCanciones.addEventListener('click', async () => {
            const estado = modal.querySelector('#canciones-estado');
            const ta = modal.querySelector('#edit-canciones');
            if (ta.value.trim() &&
                !confirm('Ya hay canciones cargadas en este disco. ¿Reemplazarlas con las nuevas?')) return;
            const original = btnTraerCanciones.textContent;
            btnTraerCanciones.disabled = true;
            btnTraerCanciones.textContent = '⏳ Buscando…';
            const datos = {
                artista: modal.querySelector('#edit-artista').value.trim(),
                album: modal.querySelector('#edit-album').value.trim(),
                discogsUrl: modal.querySelector('#edit-discogs-url')
                    ? modal.querySelector('#edit-discogs-url').value.trim() : '',
                discogsId: ''
            };
            try {
                if (estado) estado.textContent = '🎵 Buscando el tracklist en Discogs…';
                let res = await tracklistDeDiscogs(datos);
                if (!res) {
                    if (estado) estado.textContent = '📚 Discogs sin suerte — probando Wikipedia…';
                    res = await tracklistDeWikipedia(datos);
                }
                if (res && res.lineas.length) {
                    ta.value = res.lineas.join('\n');
                    if (estado) {
                        estado.textContent =
                            `✅ ${res.lineas.length} canciones (fuente: ${res.fuente}) — editable`;
                    }
                } else if (estado) {
                    estado.textContent =
                        '⚠️ No se encontró el tracklist — cargalo a mano (una canción por línea).';
                }
            } catch (e) {
                if (estado) {
                    estado.textContent = '⚠️ Error de conexión — cargalo a mano (una canción por línea).';
                }
            }
            btnTraerCanciones.disabled = false;
            btnTraerCanciones.textContent = original;
        });
    }

    // v0.9.43 — lee el estado real de todos los campos del modal.
    // Se guarda un snapshot al abrir y otro al guardar: si son iguales el
    // usuario no tocó nada y NO se marca updatedAt (así un simple abrir y
    // guardar no pisa ediciones más nuevas de la nube). Comparar los
    // valores del formulario y no los de `disco` evita falsos positivos:
    // el modal escribe false/'no'/'' donde el registro no tenía el campo.
    const leerEstadoModal = () => ({
        artista: modal.querySelector('#edit-artista').value.trim(),
        album: modal.querySelector('#edit-album').value.trim(),
        fecha: modal.querySelector('#edit-fecha').value,
        anioEdicion: modal.querySelector('#edit-anio-edicion').value || '',
        fechaAprox: modal.querySelector('#edit-fecha-aprox').checked,
        edicionAprox: modal.querySelector('#edit-edicion-aprox').checked,
        formato: modal.querySelector('#edit-formato').value,
        formatoDetalle: modal.querySelector('#edit-formato-detalle').value.trim(),
        sello: modal.querySelector('#edit-sello').value.trim(),
        genero: modal.querySelector('#edit-genero').value.trim(),
        estado: modal.querySelector('#edit-estado').value,
        estadoTapa: modal.querySelector('#edit-estado-tapa').value,
        tieneInsert: modal.querySelector('#edit-tiene-insert').value,
        enVenta: modal.querySelector('#edit-en-venta').checked,
        vendido: modal.querySelector('#edit-vendido').checked,
        catVisible: modal.querySelector('#edit-cat-visible').checked,
        runout: modal.querySelector('#edit-runout').value.trim(),
        catalogo: modal.querySelector('#edit-catalogo').value.trim(),
        barcode: modal.querySelector('#edit-barcode').value.trim(),
        sidMastering: modal.querySelector('#edit-sid-mastering').value.trim().toUpperCase(),
        sidMould: modal.querySelector('#edit-sid-mould').value.trim().toUpperCase(),
        discogsUrl: modal.querySelector('#edit-discogs-url').value.trim(),
        spotifyUrl: modal.querySelector('#edit-spotify-url').value.trim(),
        youtubeUrl: modal.querySelector('#edit-youtube-url').value.trim(),
        mostrarSpotify: modal.querySelector('#edit-mostrar-spotify').checked,
        mostrarYouTube: modal.querySelector('#edit-mostrar-youtube').checked,
        precioUsd: modal.querySelector('#edit-precio-usd').value || '',
        notas: modal.querySelector('#edit-notas').value.trim(),
        resena: modal.querySelector('#edit-resena').value.trim(),
        canciones: (modal.querySelector('#edit-canciones').value || '').replace(/\r\n/g, '\n').trim(),
        mostrarCanciones: modal.querySelector('#edit-mostrar-canciones').checked,
        tapa: editTapaUrl || ''
    });
    const estadoInicial = leerEstadoModal();

    modal.querySelector('#modal-save').addEventListener('click', () => {
        const f = leerEstadoModal();
        disco.artista = f.artista;
        disco.album = f.album;
        disco.fecha = f.fecha;
        disco.anioEdicion = f.anioEdicion;
        disco.fechaAprox = f.fechaAprox;
        disco.edicionAprox = f.edicionAprox;
        disco.formato = f.formato;
        disco.formatoDetalle = f.formatoDetalle;
        disco.sello = f.sello;
        disco.genero = f.genero;
        disco.estado = f.estado;
        disco.estadoTapa = f.estadoTapa;
        disco.tieneInsert = f.tieneInsert;
        disco.enVenta = f.enVenta;
        disco.vendido = f.vendido;
        if (disco.vendido) disco.enVenta = false;
        disco.catOculto = !f.catVisible;
        disco.runout = f.runout;
        disco.catalogo = f.catalogo;
        disco.barcode = f.barcode;
        disco.sidMastering = f.sidMastering;
        disco.sidMould = f.sidMould;
        disco.discogsUrl = f.discogsUrl;
        disco.spotifyUrl = f.spotifyUrl;
        disco.youtubeUrl = f.youtubeUrl;
        disco.mostrarSpotify = f.mostrarSpotify;
        disco.mostrarYouTube = f.mostrarYouTube;
        disco.precioUsd = f.precioUsd;
        disco.cotizacionBlue = disco.cotizacionBlue || cotizacionBlue || '';
        disco.notas = f.notas;
        disco.resena = f.resena;
        disco.canciones = f.canciones;
        disco.mostrarCanciones = f.mostrarCanciones;
        disco.tapa = f.tapa;

        if (!disco.artista || !disco.album || !disco.fecha) {
            alert('Completá artista, álbum y fecha');
            return;
        }

        // v0.9.43 — marcar edición solo si el usuario tocó algo del
        // formulario; en el merge gana el registro con updatedAt más nuevo
        if (JSON.stringify(f) !== JSON.stringify(estadoInicial)) {
            disco.updatedAt = new Date().toISOString();
        }
        guardarDiscos();
        renderAll();
        modal.remove();
    });
}

function toggleResena(id) {
    const el = document.getElementById(`resena-${id}`);
    if (el) el.classList.toggle('hidden');
}

function copiarResena(id) {
    const disco = discos.find(d => d.id === id);
    if (!disco || !disco.resena) return;
    navigator.clipboard.writeText(disco.resena).then(() => {
        const btn = document.getElementById(`copy-${id}`);
        btn.textContent = 'Copiado!';
        setTimeout(() => btn.textContent = 'Copiar', 1500);
    });
}

// Visor de canciones desde la lista de la app (solo lectura)
function verCanciones(id) {
    const d = discos.find(x => x.id === id);
    if (!d || !d.canciones) return;
    const escH = s => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const lineas = d.canciones.split('\n').map(s => s.trim()).filter(Boolean);
    const filas = lineas.map((l, i) => {
        const m = l.match(/^([A-Za-z]{0,2}\d+[A-Za-z]?)\.?\s+(.+)$/);
        const pref = m ? m[1] : String(i + 1);
        const tit = m ? m[2] : l;
        return `<div style="display:flex;gap:10px;padding:5px 0;border-bottom:1px solid var(--border);font-size:0.88rem">
            <span style="color:#e6b800;font-weight:700;min-width:32px;text-align:right;flex-shrink:0">${escH(pref)}</span>
            <span>${escH(tit)}</span></div>`;
    }).join('');
    const ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.innerHTML = `<div class="modal" style="max-width:440px">
        <div class="modal-header">
            <h3>🎵 ${titleCase(d.album)} — canciones</h3>
            <button class="modal-close" id="vc-close">&times;</button>
        </div>
        <div class="modal-body">${filas}</div>
    </div>`;
    document.body.appendChild(ov);
    ov.querySelector('#vc-close').addEventListener('click', () => ov.remove());
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
}

function limpiarFormulario() {
    elements.form.reset();
    elements.searchArtista.value = '';
    elements.searchAlbum.value = '';
    elements.fechaAviso.classList.add('hidden');
    elements.resena.value = '';
    document.getElementById('estado').value = '';
    document.getElementById('estado-tapa').value = '';
    document.getElementById('tiene-insert').value = 'no';
    document.getElementById('anio-edicion').value = '';
    document.getElementById('formato-detalle').value = '';
    document.getElementById('runout').value = '';
    document.getElementById('catalogo').value = '';
    document.getElementById('barcode').value = '';
    document.getElementById('sid-mastering').value = '';
    document.getElementById('sid-mould').value = '';
    document.getElementById('discogs-url-edit').value = '';
    document.getElementById('precio-usd').value = '';
    document.getElementById('precio-ars-display').textContent = '—';
    tapaDataUrl = null;
    elements.tapaPreview.classList.add('hidden');
    elements.tapaPlaceholder.classList.remove('hidden');
    elements.tapaFile.value = '';
    ['datos-details', 'edicion-details'].forEach(id =>
        document.getElementById(id)?.classList.remove('section-glow'));
    ['search-artista', 'search-album', 'discogs-url', 'discogs-search-value',
     'artista', 'album', 'fecha'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

// ============================================
// NOTIFICACIONES IN-APP (TOAST CON TAPA)
// ============================================

function showToast(disco, tipo) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    
    const tapaHtml = disco.tapa
        ? `<img class="toast-tapa" src="${disco.tapa}" alt="Tapa">`
        : `<div class="toast-tapa-placeholder">🎵</div>`;
    
    let title, detail;
    if (tipo === 'hoy') {
        title = '¡HOY cumple años!';
        detail = '¡Prepará tu posteo!';
    } else if (tipo === 'manana') {
        title = '¡MAÑANA cumple años!';
        detail = '¿Ya tenés la foto lista?';
    } else {
        const anio = disco.anio || getAnniversaryYear(disco.fecha);
        title = `${anio}° aniversario`;
        detail = `Faltan ${disco.dias} día${disco.dias !== 1 ? 's' : ''}`;
    }
    
    toast.innerHTML = `
        ${tapaHtml}
        <div class="toast-body">
            <div class="toast-title">${titleCase(disco.album)}</div>
            <div class="toast-artist">${titleCase(disco.artista)}</div>
            <div class="toast-detail">${detail}</div>
        </div>
    `;
    
    toast.addEventListener('click', () => {
        toast.classList.add('salir');
        setTimeout(() => toast.remove(), 300);
    });
    
    container.appendChild(toast);
    
    setTimeout(() => {
        if (toast.parentNode) {
            toast.classList.add('salir');
            setTimeout(() => toast.remove(), 300);
        }
    }, 8000);
}

function verificarNotificacionesHoy() {
    discos.forEach(disco => {
        const dias = getDiasHastaAniversario(disco.fecha);
        if (dias === 0) {
            showToast(disco, 'hoy');
        } else if (dias === 1) {
            showToast(disco, 'manana');
        }
    });
}

function verificarPermisosNotificacion() {
    elements.notificationBanner.classList.add('hidden');
}

function pedirPermisoNotificacion() {
    elements.notificationBanner.classList.add('hidden');
}

// ============================================
// EVENT LISTENERS
// ============================================

// Tapa - selección de imagen
function handleTapaFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
        tapaDataUrl = await resizeImage(e.target.result);
        elements.tapaPreviewImg.src = tapaDataUrl;
        elements.tapaPreview.classList.remove('hidden');
        elements.tapaPlaceholder.classList.add('hidden');
    };
    reader.readAsDataURL(file);
}

elements.tapaFile.addEventListener('change', (e) => {
    handleTapaFile(e.target.files[0]);
});

elements.tapaRemove.addEventListener('click', () => {
    tapaDataUrl = null;
    elements.tapaPreview.classList.add('hidden');
    elements.tapaPlaceholder.classList.remove('hidden');
    elements.tapaFile.value = '';
});

// Webcam
let webcamStream = null;

function abrirWebcam(onCapture) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="webcam-modal">
            <div class="modal-header">
                <h3>Tomar foto</h3>
                <button class="modal-close" id="webcam-close">&times;</button>
            </div>
            <div class="webcam-video-container">
                <video id="webcam-video" autoplay playsinline></video>
                <canvas id="webcam-canvas"></canvas>
            </div>
            <button class="webcam-capture-btn" id="webcam-capture" title="Capturar" disabled></button>
            <button class="webcam-switch-btn" id="webcam-switch">Cambiar cámara</button>
        </div>
    `;
    document.body.appendChild(modal);

    const video = modal.querySelector('#webcam-video');
    const canvas = modal.querySelector('#webcam-canvas');
    const captureBtn = modal.querySelector('#webcam-capture');
    let facingMode = 'environment';
    let videoReady = false;

    video.addEventListener('canplay', () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
            videoReady = true;
            captureBtn.disabled = false;
        }
    });

    async function startCamera() {
        if (webcamStream) {
            webcamStream.getTracks().forEach(t => t.stop());
        }
        try {
            webcamStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: facingMode, aspectRatio: { ideal: 1 } },
                audio: false
            });
            video.srcObject = webcamStream;
        } catch (err) {
            console.error('Error cámara:', err);
            modal.querySelector('.webcam-video-container').innerHTML =
                '<div class="webcam-error">No se pudo acceder a la cámara.<br>Probá con "Elegir archivo" en su lugar.</div>';
            modal.querySelector('#webcam-capture').style.display = 'none';
            modal.querySelector('#webcam-switch').style.display = 'none';
        }
    }

    startCamera();

    modal.querySelector('#webcam-capture').addEventListener('click', async () => {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!videoReady || !vw || !vh) {
            alert('La cámara aún está iniciando, esperá un segundo e intentá de nuevo.');
            return;
        }
        const size = Math.min(vw, vh);
        const sx = (vw - size) / 2;
        const sy = (vh - size) / 2;
        canvas.width = size;
        canvas.height = size;
        canvas.getContext('2d').drawImage(video, sx, sy, size, size, 0, 0, size, size);
        const dataUrl = await resizeImage(canvas.toDataURL('image/jpeg', 0.8));
        if (typeof onCapture === 'function') {
            onCapture(dataUrl);
        } else {
            tapaDataUrl = dataUrl;
            elements.tapaPreviewImg.src = dataUrl;
            elements.tapaPreview.classList.remove('hidden');
            elements.tapaPlaceholder.classList.add('hidden');
        }
        closeModal();
    });

    modal.querySelector('#webcam-switch').addEventListener('click', () => {
        facingMode = facingMode === 'environment' ? 'user' : 'environment';
        videoReady = false;
        captureBtn.disabled = true;
        startCamera();
    });

    function closeModal() {
        if (webcamStream) {
            webcamStream.getTracks().forEach(t => t.stop());
            webcamStream = null;
        }
        modal.remove();
    }

    modal.querySelector('#webcam-close').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
}

elements.btnTapaCamera.addEventListener('click', () => abrirWebcam(null));

// Búsqueda en Wikipedia
elements.btnSearchWiki.addEventListener('click', async () => {
    const artista = elements.searchArtista.value.trim();
    const album = elements.searchAlbum.value.trim();
    
    if (!artista || !album) {
        alert('Escribí el nombre de la banda y del disco');
        return;
    }
    
    elements.btnSearchWiki.disabled = true;
    elements.btnSearchWiki.textContent = 'Buscando...';
    elements.searchLoading.classList.remove('hidden');
    
    try {
        const datos = await buscarFechaWikipedia(artista, album);
        
        // Llenar el formulario
        elements.artista.value = titleCase(artista);
        elements.album.value = titleCase(album);
        ['artista', 'album'].forEach(id =>
            document.getElementById(id).dispatchEvent(new Event('input', { bubbles: true })));
        
        if (datos.fecha) {
            elements.fecha.value = datos.fecha;
            document.getElementById('fecha-aprox').checked = false;
            verificarFechaAlerta();
            invitarSecciones();
            ['artista', 'album', 'fecha'].forEach(id =>
                document.getElementById(id).dispatchEvent(new Event('input', { bubbles: true })));
        } else {
            alert('No encontré la fecha. Ingresala manualmente.');
            elements.fecha.focus();
        }
        
        if (datos.sello) {
            elements.sello.value = datos.sello;
        }
        
        if (datos.genero) {
            elements.genero.value = datos.genero;
        }
        
        if (datos.fecha) {
            alert(`Datos encontrados:\nFecha: ${formatDateShort(datos.fecha)}\nSello: ${datos.sello || 'No encontrado'}\nGénero: ${datos.genero || 'No encontrado'}`);
        }
        
    } catch (error) {
        console.error('Error:', error);
        alert('Error al buscar. Intentá de nuevo.');
    } finally {
        elements.btnSearchWiki.disabled = false;
        elements.btnSearchWiki.textContent = 'Buscar fecha';
        elements.searchLoading.classList.add('hidden');
    }
});

// Buscar en Discogs
elements.btnFetchDiscogs.addEventListener('click', async () => {
    const url = elements.discogsUrl.value.trim();
    if (!url) {
        alert('Pegá un link de Discogs');
        return;
    }
    
    elements.btnFetchDiscogs.disabled = true;
    elements.btnFetchDiscogs.textContent = 'Buscando...';
    
    try {
        const disco = await buscarEnDiscogs(url);
        if (disco) {
            elements.artista.value = titleCase(disco.artista);
            elements.album.value = titleCase(disco.album);
            elements.fecha.value = disco.fecha;
            document.getElementById('fecha-aprox').checked = false;
            document.getElementById('edicion-aprox').checked = false;
            verificarFechaAlerta();
            if (disco.anioEdicion) document.getElementById('anio-edicion').value = disco.anioEdicion;
            elements.formato.value = disco.formato;
            if (disco.formatoDetalle) document.getElementById('formato-detalle').value = disco.formatoDetalle;
            elements.sello.value = disco.sello;
            if (disco.genero) elements.genero.value = disco.genero;
            if (disco.runout) document.getElementById('runout').value = disco.runout;
            if (disco.catalogo) document.getElementById('catalogo').value = disco.catalogo;
            if (disco.barcode) document.getElementById('barcode').value = disco.barcode;
            if (disco.sidMastering) document.getElementById('sid-mastering').value = disco.sidMastering;
            if (disco.sidMould) document.getElementById('sid-mould').value = disco.sidMould;
            document.getElementById('discogs-url-edit').value = url;
            if (disco.notas) elements.notas.value = disco.notas.substring(0, 500);
            
            // Mostrar tapa descargada de Discogs
            if (disco.tapa) {
                tapaDataUrl = disco.tapa;
                elements.tapaPreviewImg.src = tapaDataUrl;
                elements.tapaPreview.classList.remove('hidden');
                elements.tapaPlaceholder.classList.add('hidden');
            }
            
            elements.discogsUrl.value = '';
            invitarSecciones();
            ['artista', 'album', 'fecha', 'discogs-url', 'sello', 'genero',
             'formato-detalle', 'runout', 'catalogo', 'barcode',
             'sid-mastering', 'sid-mould'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
            });
        }
    } catch (error) {
        console.error('Error:', error);
    } finally {
        elements.btnFetchDiscogs.disabled = false;
        elements.btnFetchDiscogs.textContent = 'Buscar en Discogs';
    }
});

// ============================================
// BÚSQUEDA DE EDICIÓN EN DISCOGS
// (por barcode / matriz-runout / catálogo + país)
// ============================================

let discogsSearchMethod = 'barcode';

document.querySelectorAll('.search-tab').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.search-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        discogsSearchMethod = btn.dataset.method;
        const placeholders = {
            barcode: 'Código de barras (ej: 886976239510)',
            matrix: 'Matriz/runout (ej: T8-374-M1A)',
            catno: 'N° de catálogo (ej: NBLP 7122)'
        };
        document.getElementById('discogs-search-value').placeholder = placeholders[discogsSearchMethod] || 'Valor a buscar';
    });
});

function saveDiscogsToken(token) {
    if (token) localStorage.setItem('discogs_token', token);
}

document.getElementById('discogs-search-format')?.addEventListener('change', (e) => {
    document.getElementById('sid-row').classList.toggle('hidden', e.target.value !== 'CD');
});

document.getElementById('btn-discogs-search')?.addEventListener('click', async () => {
    const value = document.getElementById('discogs-search-value').value.trim();
    const country = document.getElementById('discogs-search-country').value;
    const artist = document.getElementById('discogs-search-artist').value.trim();
    const album = document.getElementById('discogs-search-album').value.trim();
    const year = document.getElementById('discogs-search-year').value.trim();
    const qty = document.getElementById('discogs-search-qty').value;
    const searchFormat = document.getElementById('discogs-search-format').value;
    const sidMastering = document.getElementById('discogs-search-sid-mastering').value.trim();
    const sidMould = document.getElementById('discogs-search-sid-mould').value.trim();
    const tokenInput = document.getElementById('discogs-token');
    const token = (tokenInput.value.trim() || localStorage.getItem('discogs_token') || '').trim();
    const loading = document.getElementById('discogs-search-loading');
    const resultsBox = document.getElementById('discogs-search-results');

    if (!value) { alert('Ingresá el valor a buscar'); return; }
    if (!token) { alert('Pegá tu token de Discogs (se guarda en este navegador)'); tokenInput.focus(); return; }
    saveDiscogsToken(token);
    tokenInput.value = '';

    const params = new URLSearchParams({ type: 'release', per_page: '20', token });
    if (discogsSearchMethod === 'barcode') params.set('barcode', value);
    else if (discogsSearchMethod === 'catno') params.set('catno', value);
    else params.set('q', [value, sidMastering, sidMould].filter(Boolean).join(' '));
    if (country) params.set('country', country);
    if (artist) params.set('artist', artist);
    if (album) params.set('release_title', album);
    if (year) params.set('year', year);
    if (searchFormat) params.set('format', searchFormat);

    loading.classList.remove('hidden');
    resultsBox.innerHTML = '';

    try {
        async function fetchSearch(p) {
            const resp = await fetch(`https://api.discogs.com/database/search?${p.toString()}`, {
                headers: { 'User-Agent': 'MisDiscosApp/1.0' }
            });
            if (resp.status === 401) throw new Error('Token inválido (401)');
            if (resp.status === 429) throw new Error('Límite de Discogs (60/min), esperá un minuto');
            if (!resp.ok) throw new Error(`Error ${resp.status}`);
            return resp.json();
        }
        const sidUsed = discogsSearchMethod === 'matrix' && (sidMastering || sidMould);
        let data = await fetchSearch(params);
        let results = data.results || [];
        let sidFallback = false;
        if (results.length === 0 && sidUsed) {
            params.set('q', value);
            data = await fetchSearch(params);
            results = data.results || [];
            sidFallback = results.length > 0;
        }
        if (qty) {
            results = results.filter(r =>
                String(r.format_quantity) === qty ||
                (r.formats || []).some(f => String(f.qty) === qty)
            );
        }
        if (results.length === 0) {
            resultsBox.innerHTML = '<p class="empty-message">Sin resultados. Probá con otro valor o sin filtro de país.</p>';
            return;
        }
        const fallbackNote = sidFallback
            ? '<p class="empty-message">Sin coincidencias con SID; mostrando sin SID.</p>'
            : '';
        resultsBox.innerHTML = fallbackNote + results.map(r => {
            const releaseUrl = `https://www.discogs.com${r.uri}`;
            const labels = (r.label || []).slice(0, 2).join(' / ');
            const qtyPrefix = r.format_quantity > 1 ? `${r.format_quantity} x ` : '';
            const formats = qtyPrefix + (r.format || []).slice(0, 3).join(', ');
            return `
                <div class="discogs-result">
                    ${r.thumb ? `<img src="${r.thumb}" alt="Tapa" loading="lazy">` : ''}
                    <div class="discogs-result-info">
                        <strong>${r.title || ''}</strong>
                        <span>${r.country || ''}${r.year ? ` · ${r.year}` : ''}${labels ? ` · ${labels}` : ''}</span><br>
                        <span>${r.catno ? `Cat: ${r.catno}` : ''}${formats ? ` · ${formats}` : ''}</span>
                    </div>
                    <button class="btn-secondary" onclick="usarDiscogsUrl('${releaseUrl}')">Copiar link</button>
                </div>
            `;
        }).join('');
    } catch (e) {
        console.error('Error búsqueda Discogs:', e);
        resultsBox.innerHTML = `<p class="empty-message">Error: ${e.message}</p>`;
    } finally {
        loading.classList.add('hidden');
    }
});

function usarDiscogsUrl(url) {
    elements.discogsUrl.value = url;
    elements.discogsUrl.dispatchEvent(new Event('input', { bubbles: true }));
    if (navigator.clipboard) navigator.clipboard.writeText(url).catch(() => {});
    document.getElementById('discogs-link-box').open = true;
    elements.discogsUrl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    elements.discogsUrl.focus();
}

// ============================================
// ESCÁNER DE CÓDIGO DE BARRAS (cámara)
// ============================================

document.getElementById('btn-barcode-scan')?.addEventListener('click', async () => {
    const token = (document.getElementById('discogs-token').value.trim()
        || localStorage.getItem('discogs_token') || '').trim();
    if (!token) {
        alert('Pegá tu token de Discogs primero (se guarda en este navegador)');
        document.getElementById('discogs-token').focus();
        return;
    }
    if (!('BarcodeDetector' in window)) {
        escanearConZxing();
        return;
    }

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="webcam-modal">
            <div class="modal-header">
                <h3>Escanear código</h3>
                <button class="modal-close" id="scan-close">&times;</button>
            </div>
            <div class="webcam-video-container scan-frame">
                <video id="scan-video" autoplay playsinline muted></video>
            </div>
            <p class="search-hint" style="text-align:center">Apuntá al código de barras</p>
            <button class="webcam-switch-btn" id="scan-cancel">Cancelar</button>
        </div>
    `;
    document.body.appendChild(modal);

    const video = modal.querySelector('#scan-video');
    let stream = null;
    let scanning = true;

    function closeScanner() {
        scanning = false;
        if (stream) {
            stream.getTracks().forEach(t => t.stop());
            stream = null;
        }
        modal.remove();
    }
    modal.querySelector('#scan-close').addEventListener('click', closeScanner);
    modal.querySelector('#scan-cancel').addEventListener('click', closeScanner);

    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false
        });
        video.srcObject = stream;
        await video.play().catch(() => {});
    } catch (err) {
        console.error('Error cámara scanner:', err);
        modal.querySelector('.webcam-video-container').innerHTML =
            '<div class="webcam-error">No se pudo acceder a la cámara.</div>';
        return;
    }

    const detector = new BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf']
    });

    async function scanLoop() {
        if (!scanning) return;
        try {
            if (video.readyState >= 2 && video.videoWidth > 0) {
                const codes = await detector.detect(video);
                if (codes && codes.length > 0 && codes[0].rawValue) {
                    const code = codes[0].rawValue.replace(/\s/g, '');
                    closeScanner();
                    usarCodigoEscaneado(code);
                    return;
                }
            }
        } catch (e) { /* seguir intentando */ }
        setTimeout(scanLoop, 400);
    }
    scanLoop();
});

function usarCodigoEscaneado(code) {
    document.querySelectorAll('.search-tab').forEach(b =>
        b.classList.toggle('active', b.dataset.method === 'barcode'));
    discogsSearchMethod = 'barcode';
    document.getElementById('discogs-search-value').value = code;
    document.getElementById('btn-discogs-search').click();
}

// Fallback para navegadores sin BarcodeDetector (Firefox):
// carga perezosa de ZXing y escanea con la cámara trasera
function cargarZxing() {
    return new Promise((resolve, reject) => {
        if (window.ZXingBrowser && window.ZXingBrowser.BrowserMultiFormatReader) {
            resolve();
            return;
        }
        const s = document.createElement('script');
        s.src = './zxing-browser.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('No se pudo cargar el lector'));
        document.head.appendChild(s);
    });
}

async function escanearConZxing() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="webcam-modal">
            <div class="modal-header">
                <h3>Escanear código</h3>
                <button class="modal-close" id="scan-close">&times;</button>
            </div>
            <div class="webcam-video-container scan-frame">
                <video id="scan-video" playsinline muted></video>
            </div>
            <p class="search-hint" style="text-align:center">Apuntá al código de barras (modo compatible)</p>
            <button class="webcam-switch-btn" id="scan-cancel">Cancelar</button>
        </div>
    `;
    document.body.appendChild(modal);

    const video = modal.querySelector('#scan-video');
    let reader = null;
    let cerrado = false;

    function cerrar() {
        cerrado = true;
        try {
            if (reader && typeof reader.reset === 'function') reader.reset();
        } catch (e) {}
        try {
            const stream = video.srcObject;
            if (stream) stream.getTracks().forEach(t => t.stop());
        } catch (e) {}
        modal.remove();
    }
    modal.querySelector('#scan-close').addEventListener('click', cerrar);
    modal.querySelector('#scan-cancel').addEventListener('click', cerrar);

    try {
        await cargarZxing();
    } catch (e) {
        console.error(e);
        modal.querySelector('.webcam-video-container').innerHTML =
            '<div class="webcam-error">No se pudo cargar el lector.<br>Ingresá el código manualmente.</div>';
        return;
    }

    // Pedir permiso primero para poder elegir la cámara trasera por nombre
    try {
        const tmp = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        tmp.getTracks().forEach(t => t.stop());
    } catch (e) { /* seguimos igual, el lector pide permiso */ }

    let deviceId = null;
    try {
        const devices = await window.ZXingBrowser.BrowserMultiFormatReader.listVideoInputDevices();
        const trasera = devices.find(d => /back|rear|trasera|environment/i.test(d.label || ''));
        deviceId = (trasera || devices[0])?.deviceId || null;
    } catch (e) { /* usar default */ }

    try {
        reader = new window.ZXingBrowser.BrowserMultiFormatReader();
        reader.decodeFromVideoDevice(deviceId, video, (result, err) => {
            if (cerrado) return;
            if (result && typeof result.getText === 'function') {
                const code = (result.getText() || '').replace(/\s/g, '');
                if (code) {
                    cerrar();
                    usarCodigoEscaneado(code);
                }
            }
            // los errores por frame (NotFound) se ignoran y sigue escaneando
        });
    } catch (e) {
        console.error('Error scanner ZXing:', e);
        modal.querySelector('.webcam-video-container').innerHTML =
            '<div class="webcam-error">No se pudo iniciar la cámara.</div>';
    }
}

// Precargar token guardado al iniciar (se muestra vacío por seguridad,
// pero se usa el guardado si el campo está vacío)
document.getElementById('discogs-token').placeholder = localStorage.getItem('discogs_token')
    ? 'Token guardado ✓ (pegá otro para cambiarlo)'
    : 'Token de Discogs (se guarda en este navegador)';

// Formulario
elements.form.addEventListener('invalid', () => {
    document.getElementById('datos-details').open = true;
}, true);

elements.form.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const disco = {
        artista: elements.artista.value.trim(),
        album: elements.album.value.trim(),
        fecha: elements.fecha.value,
        anioEdicion: document.getElementById('anio-edicion').value || '',
        fechaAprox: document.getElementById('fecha-aprox').checked,
        edicionAprox: document.getElementById('edicion-aprox').checked,
        formato: elements.formato.value,
        formatoDetalle: document.getElementById('formato-detalle').value.trim(),
        sello: elements.sello.value.trim(),
        genero: elements.genero.value.trim(),
        estado: document.getElementById('estado').value,
        estadoTapa: document.getElementById('estado-tapa').value,
        tieneInsert: document.getElementById('tiene-insert').value,
        runout: document.getElementById('runout').value.trim(),
        catalogo: document.getElementById('catalogo').value.trim(),
        barcode: document.getElementById('barcode').value.trim(),
        sidMastering: document.getElementById('sid-mastering').value.trim().toUpperCase(),
        sidMould: document.getElementById('sid-mould').value.trim().toUpperCase(),
        discogsUrl: document.getElementById('discogs-url-edit').value.trim(),
        precioUsd: document.getElementById('precio-usd').value || '',
        cotizacionBlue: cotizacionBlue || '',
        notas: elements.notas.value.trim(),
        resena: elements.resena.value.trim(),
        tapa: tapaDataUrl || ''
    };
    
    if (!disco.artista || !disco.album || !disco.fecha) {
        alert('Completá artista, álbum y fecha');
        return;
    }
    
    const agregado = agregarDisco(disco);
    if (agregado) {
        limpiarFormulario();
        navegarA('screen-aniversarios');
    }
});

// Filtros
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderColeccion(btn.dataset.filter);
    });
});

// Ordenamiento
document.querySelectorAll('.sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentSort = btn.dataset.sort;
        renderColeccion();
    });
});

// Búsqueda en colección
document.getElementById('buscar-coleccion').addEventListener('input', (e) => {
    currentSearch = e.target.value.trim();
    renderColeccion();
});

// Alerta de fecha poco fiable (solo año)
function verificarFechaAlerta() {
    const fecha = document.getElementById('fecha').value;
    const alerta = document.getElementById('fecha-alert');
    if (fecha && fecha.endsWith('-01-01')) {
        alerta.classList.remove('hidden');
    } else {
        alerta.classList.add('hidden');
    }
}
document.getElementById('fecha').addEventListener('change', verificarFechaAlerta);

// Notificaciones
elements.btnAllowNotif?.addEventListener('click', pedirPermisoNotificacion);
elements.btnDenyNotif?.addEventListener('click', () => {
    elements.notificationBanner.classList.add('hidden');
});

// Próximo aniversario
document.getElementById('btn-proximo-aniversario').addEventListener('click', () => {
    if (discos.length === 0) {
        alert('No tenés discos cargados todavía.');
        return;
    }

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    let proximo = null;
    let minDias = Infinity;

    discos.forEach(disco => {
        const fecha = parseDate(disco.fecha);
        const mes = fecha.getMonth();
        const dia = fecha.getDate();

        let aniversario = new Date(hoy.getFullYear(), mes, dia);
        if (aniversario < hoy) {
            aniversario = new Date(hoy.getFullYear() + 1, mes, dia);
        }

        const diff = Math.ceil((aniversario - hoy) / (1000 * 60 * 60 * 24));
        if (diff < minDias) {
            minDias = diff;
            proximo = {
                artista: disco.artista,
                album: disco.album,
                fecha: disco.fecha,
                dias: diff,
                tapa: disco.tapa || '',
                anio: aniversario.getFullYear() - fecha.getFullYear(),
                fechaAniversario: aniversario
            };
        }
    });

    if (proximo) {
        proximo.dias = minDias;
        showToast(proximo, minDias <= 1 ? (minDias === 0 ? 'hoy' : 'manana') : 'proximo');
    }
});

// ============================================
// EXPORTAR / IMPORTAR
// ============================================

function descargarArchivo(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function fechaFormateada(fechaStr) {
    if (!fechaStr) return 'Sin fecha';
    const [y, m, d] = fechaStr.split('-');
    return `${d}/${m}/${y}`;
}

// JSON
document.getElementById('btn-export-json').addEventListener('click', () => {
    const dataStr = JSON.stringify(discos, null, 2);
    descargarArchivo(dataStr, `mis-discos-${new Date().toISOString().split('T')[0]}.json`, 'application/json');
});

// Copiar URL del catálogo público
document.getElementById('btn-copy-catalog-url').addEventListener('click', () => {
    const url = 'https://pablobyteok.github.io/mis-discos-app/catalogo.html';
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
            alert('URL del catálogo copiada:\n\n' + url);
        }).catch(() => {
            prompt('Copiá la URL del catálogo:', url);
        });
    } else {
        prompt('Copiá la URL del catálogo:', url);
    }
});

// XML
document.getElementById('btn-export-xml').addEventListener('click', () => {
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<coleccion discos="' + discos.length + '">\n';
    discos.forEach(d => {
        xml += '  <disco>\n';
        xml += `    <artista>${escapeXml(expT(d.artista))}</artista>\n`;
        xml += `    <album>${escapeXml(expT(d.album))}</album>\n`;
        xml += `    <fecha>${fechaFormateada(d.fecha)}</fecha>\n`;
        xml += `    <formato>${d.formato}</formato>\n`;
        xml += `    <sello>${escapeXml(expT(d.sello))}</sello>\n`;
        xml += `    <genero>${escapeXml(expT(d.genero))}</genero>\n`;
        xml += `    <anioEdicion>${d.anioEdicion || ''}</anioEdicion>\n`;
        xml += `    <estado>${d.estado || ''}</estado>\n`;
        xml += `    <estadoTapa>${d.estadoTapa || ''}</estadoTapa>\n`;
        xml += `    <tieneInsert>${d.tieneInsert || 'no'}</tieneInsert>\n`;
        xml += `    <runout>${escapeXml(expC(d.runout))}</runout>\n`;
        xml += `    <catalogo>${escapeXml(expC(d.catalogo))}</catalogo>\n`;
        xml += `    <barcode>${escapeXml(expC(d.barcode))}</barcode>\n`;
        xml += `    <discogsUrl>${escapeXml(d.discogsUrl || '')}</discogsUrl>\n`;
        xml += `    <precioUsd>${d.precioUsd || ''}</precioUsd>\n`;
        xml += `    <cotizacionBlue>${d.cotizacionBlue || cotizacionBlue || ''}</cotizacionBlue>\n`;
        xml += `    <notas>${escapeXml(d.notas || '')}</notas>\n`;
        xml += '  </disco>\n';
    });
    xml += '</coleccion>';
    descargarArchivo(xml, `mis-discos-${new Date().toISOString().split('T')[0]}.xml`, 'application/xml');
});

function escapeXml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Normalización solo para exports (no toca la colección):
// nombres en Tipo Título, códigos en MAYÚSCULAS, texto libre intacto
function expT(s) { return titleCase(s || ''); }
function expC(s) { return (s || '').toUpperCase(); }

// DOC (HTML compatible con Word)
document.getElementById('btn-export-doc').addEventListener('click', () => {
    let html = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head><meta charset="utf-8"><title>Mi Colección de Discos</title>
<style>
body { font-family: Arial, sans-serif; padding: 40px; color: #222; }
h1 { text-align: center; border-bottom: 2px solid #333; padding-bottom: 10px; }
table { width: 100%; border-collapse: collapse; margin-top: 20px; }
th { background: #333; color: #fff; padding: 10px; text-align: left; font-size: 0.85rem; }
td { padding: 8px 10px; border-bottom: 1px solid #ddd; font-size: 0.85rem; }
tr:nth-child(even) { background: #f5f5f5; }
.formato { text-transform: uppercase; font-size: 0.75rem; font-weight: bold; }
.footer { text-align: center; margin-top: 20px; color: #999; font-size: 0.8rem; }
</style></head><body>
<h1>Mi Colección de Discos</h1>
<p style="text-align:center;color:#666;">${discos.length} discos · Exportado el ${new Date().toLocaleDateString('es-AR')}</p>
<table>
<tr><th>#</th><th>Artista</th><th>Álbum</th><th>Fecha</th><th>Edición</th><th>Formato</th><th>Sello</th><th>Género</th><th>Estado</th><th>Tapa</th><th>Catálogo</th><th>Runout</th><th>Precio USD</th></tr>`;
    discos.forEach((d, i) => {
        html += `<tr><td>${i + 1}</td><td>${expT(d.artista)}</td><td>${expT(d.album)}</td><td>${fechaFormateada(d.fecha)}</td><td>${d.anioEdicion || '-'}</td><td class="formato">${d.formato}</td><td>${expT(d.sello) || '-'}</td><td>${expT(d.genero) || '-'}</td><td>${d.estado || '-'}</td><td>${d.estadoTapa || '-'}</td><td>${expC(d.catalogo) || '-'}</td><td>${expC(d.runout) || '-'}</td><td>${d.precioUsd ? '$' + d.precioUsd + ' USD' : '-'}</td></tr>`;
    });
    html += `</table><div class="footer">Generado por Mis Discos App</div></body></html>`;
    descargarArchivo(html, `mis-discos-${new Date().toISOString().split('T')[0]}.doc`, 'application/msword');
});

// PDF (usa print)
document.getElementById('btn-export-pdf').addEventListener('click', () => {
    const win = window.open('', '_blank');
    let bodyRows = '';
    discos.forEach((d, i) => {
        bodyRows += `<tr><td>${i + 1}</td><td>${expT(d.artista)}</td><td>${expT(d.album)}</td><td>${fechaFormateada(d.fecha)}</td><td>${d.anioEdicion || '-'}</td><td>${d.formato}</td><td>${expT(d.sello) || '-'}</td><td>${expT(d.genero) || '-'}</td><td>${d.estado || '-'}</td><td>${d.estadoTapa || '-'}</td><td>${expC(d.catalogo) || '-'}</td><td>${d.precioUsd ? '$' + d.precioUsd + ' USD' : '-'}</td></tr>`;
    });
    win.document.write(`<!DOCTYPE html><html><head><title>Mis Discos</title>
<style>
body { font-family: Arial, sans-serif; padding: 30px; color: #111; }
h1 { text-align: center; font-size: 1.5rem; margin-bottom: 5px; }
p.sub { text-align: center; color: #666; font-size: 0.85rem; margin-bottom: 20px; }
table { width: 100%; border-collapse: collapse; }
th { background: #222; color: #fff; padding: 8px; text-align: left; font-size: 0.8rem; }
td { padding: 6px 8px; border-bottom: 1px solid #ddd; font-size: 0.8rem; }
tr:nth-child(even) { background: #f5f5f5; }
@media print { body { padding: 15px; } }
</style></head><body>
<h1>Mi Colección de Discos</h1>
<p class="sub">${discos.length} discos · ${new Date().toLocaleDateString('es-AR')}</p>
<table><tr><th>#</th><th>Artista</th><th>Álbum</th><th>Fecha</th><th>Edición</th><th>Formato</th><th>Sello</th><th>Género</th><th>Estado</th><th>Tapa</th><th>Catálogo</th><th>Precio USD</th></tr>
${bodyRows}</table>
<script>window.onload=function(){window.print();}<\/script></body></html>`);
    win.document.close();
});

// Importar JSON
document.getElementById('btn-import').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const importados = JSON.parse(event.target.result);
            if (!Array.isArray(importados)) {
                alert('Archivo inválido');
                return;
            }
            
            let agregados = 0;
            importados.forEach(d => {
                if (!discoExiste(d.album, d.artista, d.formato)) {
                    d.id = generarId();
                    discos.push(d);
                    agregados++;
                }
            });
            
            guardarDiscos();
            renderAll();
            alert(`${agregados} discos importados`);
        } catch (err) {
            alert('Error: ' + err.message);
        }
    };
    reader.readAsText(file);
});

// ============================================
// BOTTOM NAVIGATION + TRANSITIONS
// ============================================

const screenOrder = ['screen-agregar', 'screen-aniversarios', 'screen-coleccion'];

let clickAudio = null;

function initAudio() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        clickAudio = ctx;

        const bufferSize = 80;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 12);
        }

        clickAudio._buffer = buffer;
    } catch (e) {
        console.log('Audio no disponible');
    }
}

function playClick() {
    if (!clickAudio || !clickAudio._buffer) return;
    try {
        if (clickAudio.state === 'suspended') clickAudio.resume();

        const source = clickAudio.createBufferSource();
        const gain = clickAudio.createGain();

        source.buffer = clickAudio._buffer;
        gain.gain.value = 0.08;

        source.connect(gain);
        gain.connect(clickAudio.destination);

        source.start(0);
        source.stop(clickAudio.currentTime + 0.06);
    } catch (e) {}
}

let currentScreen = 'screen-agregar';
let isTransitioning = false;

function initNavigation() {
    const navBtns = document.querySelectorAll('.nav-btn');
    const screens = document.querySelectorAll('.screen');

    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetScreen = btn.dataset.screen;
            if (targetScreen === currentScreen || isTransitioning) return;

            playClick();
            navigateTo(targetScreen);
        });
    });
}

function navigateTo(targetScreen) {
    if (isTransitioning) return;
    isTransitioning = true;

    const screens = document.querySelectorAll('.screen');
    const navBtns = document.querySelectorAll('.nav-btn');

    const currentIndex = screenOrder.indexOf(currentScreen);
    const targetIndex = screenOrder.indexOf(targetScreen);
    const goingRight = targetIndex > currentIndex;

    const oldScreen = document.getElementById(currentScreen);
    const newScreen = document.getElementById(targetScreen);

    oldScreen.classList.remove('active');
    oldScreen.classList.add(goingRight ? 'exit-left' : 'exit-right');

    newScreen.style.display = 'block';
    newScreen.style.transition = 'none';
    newScreen.style.opacity = '0';
    newScreen.style.transform = `scale(0.97) translateX(${goingRight ? '30px' : '-30px'})`;

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            newScreen.style.transition = 'opacity 0.25s cubic-bezier(0.4, 0, 0.2, 1), transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)';
            newScreen.style.opacity = '1';
            newScreen.style.transform = 'scale(1) translateX(0)';
            newScreen.classList.add('active');
        });
    });

    navBtns.forEach(b => b.classList.remove('active'));
    document.querySelector(`.nav-btn[data-screen="${targetScreen}"]`).classList.add('active');

    setTimeout(() => {
        oldScreen.classList.remove('exit-left', 'exit-right');
        oldScreen.style.display = 'none';
        oldScreen.style.transition = '';
        oldScreen.style.opacity = '';
        oldScreen.style.transform = '';
        newScreen.style.transition = '';
        newScreen.style.opacity = '';
        newScreen.style.transform = '';
        currentScreen = targetScreen;
        isTransitioning = false;
    }, 260);
}

function navegarA(screenId) {
    playClick();
    navigateTo(screenId);
}

// ============================================
// SYNC CON GITHUB GIST
// ============================================

function getSyncConfig() {
    return {
        token: localStorage.getItem('sync_token') || '',
        gistId: localStorage.getItem('sync_gist_id') || ''
    };
}

function saveSyncConfig(token, gistId) {
    localStorage.setItem('sync_token', token);
    localStorage.setItem('sync_gist_id', gistId);
}

function updateSyncStatus(msg, type) {
    const el = document.getElementById('sync-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'sync-status ' + type;
}

function updateSyncLast() {
    const el = document.getElementById('sync-last');
    const last = localStorage.getItem('sync_last');
    if (el && last) {
        el.textContent = 'Última sync: ' + new Date(last).toLocaleString('es-AR');
    }
}

// IDs eliminados (para que el sync no reviva discos borrados)
const DELETED_KEY = 'mis_discos_eliminados';

function getDeletedIds() {
    try {
        return JSON.parse(localStorage.getItem(DELETED_KEY)) || [];
    } catch (e) {
        return [];
    }
}

function addDeletedId(id) {
    const arr = getDeletedIds();
    if (id && !arr.includes(id)) {
        arr.push(id);
        localStorage.setItem(DELETED_KEY, JSON.stringify(arr.slice(-500)));
    }
}
// v0.9.43 — combina un registro local con su versión de la nube.
// Reglas: gana el que se editó más recientemente (updatedAt); si solo uno
// tiene marca de edición, gana ese; si ninguno la tiene (registros viejos,
// sin marca), gana la NUBE — así las correcciones hechas en otros
// dispositivos (fecha de Load, etc.) llegan a esta PC. Los campos vacíos
// del ganador se rellenan con el valor del otro lado para no perder datos.
function fusionarRegistro(local, remoto) {
    const tl = local.updatedAt || null;
    const tr = remoto.updatedAt || null;
    let ganaLocal;
    if (tl && tr) ganaLocal = tl > tr;
    else if (tl) ganaLocal = true;
    else if (tr) ganaLocal = false;
    else ganaLocal = false; // ambos sin marca → gana la nube
    const winner = ganaLocal ? local : remoto;
    const loser = ganaLocal ? remoto : local;
    const vacio = v => v === undefined || v === null || v === '';
    const claves = new Set([...Object.keys(winner), ...Object.keys(loser)]);
    for (const f of claves) {
        if (f === 'id') continue;
        if (!vacio(winner[f])) local[f] = winner[f];
        else if (!vacio(loser[f])) local[f] = loser[f];
    }
    if (!local.id && remoto.id) local.id = remoto.id;
    // conservar la marca de edición más nueva de ambos lados
    const t = [tl, tr].filter(Boolean).sort().pop();
    if (t) local.updatedAt = t;
}

function mergeDiscos(local, gist, eliminados) {
    const merged = [...local];
    const elim = eliminados || [];
    const clave = d => `${d.artista}|${d.album}|${d.formato || ''}`.toLowerCase();
    const byKey = new Map(local.map(d => [clave(d), d]));
    const byId = new Map(local.filter(d => d.id).map(d => [d.id, d]));
    for (const d of gist) {
        // v0.9.43: antes un mismo id se salteaba y la nube nunca actualizaba
        // nada; ahora todo registro coincide (por id o por clave) se fusiona.
        // Si el local está en la lista de eliminados, no lo usa como base:
        // el registro de la nube entra como nuevo (el filtro posterior
        // se lleva al local y evita duplicados).
        let existing = (d.id && byId.get(d.id)) || byKey.get(clave(d));
        if (existing && existing.id && elim.includes(existing.id)) existing = null;
        if (!existing) {
            merged.push(d);
            byKey.set(clave(d), d);
            if (d.id) byId.set(d.id, d);
        } else {
            fusionarRegistro(existing, d);
            byKey.set(clave(existing), existing);
        }
    }
    return merged;
}

async function syncFromGist() {
    const { token, gistId } = getSyncConfig();
    if (!token || !gistId) {
        updateSyncStatus('Configurá token y Gist ID', 'error');
        return;
    }

    const icon = document.getElementById('sync-icon');
    if (icon) icon.classList.add('syncing');
    updateSyncStatus('Syncing...', 'ok');

    try {
        // Paso 1: Bajar el Gist actual
        const getResp = await fetch(`https://api.github.com/gists/${gistId}`, {
            headers: { 'Authorization': `token ${token}` }
        });

        if (!getResp.ok) throw new Error(`Error bajando: ${getResp.status}`);

        const gist = await getResp.json();
        const fileName = Object.keys(gist.files)[0];
        const content = gist.files[fileName].content;
        let gistDiscos = [];
        let gistEliminados = [];
        try {
            const data = JSON.parse(content);
            gistDiscos = (data.discos && Array.isArray(data.discos)) ? data.discos : [];
            gistEliminados = (data.eliminados && Array.isArray(data.eliminados)) ? data.eliminados : [];
        } catch (parseErr) {
            console.warn('Gist JSON corrupto, se subiran los datos locales encima');
            gistDiscos = [];
        }

        // Unir listas de eliminados (local + gist) y filtrar
        const eliminados = [...new Set([...getDeletedIds(), ...gistEliminados])];
        localStorage.setItem(DELETED_KEY, JSON.stringify(eliminados.slice(-500)));
        gistDiscos = gistDiscos.filter(d => !eliminados.includes(d.id));

        // Paso 2: Mezclar local + gist (no pierde nada)
        // Usar `discos` en memoria (tiene tapas) como fuente local,
        // no localStorage (que guarda sin tapas por IndexedDB).
        // v0.9.43: merge con "gana el más nuevo" (updatedAt) y, para
        // registros sin marca, gana la nube (correcciones de otros equipos).
        let merged = mergeDiscos(discos, gistDiscos, eliminados);
        // Sanear: un solo registro por ID (vale el primero) y fuera eliminados
        const vistos = new Set();
        merged = merged.filter(d => {
            if (!d.id) return true;
            if (eliminados.includes(d.id) || vistos.has(d.id)) return false;
            vistos.add(d.id);
            return true;
        });
        // Recuperar tapas de IndexedDB para discos venidos del Gist
        for (const d of merged) {
            if (!d.tapa) {
                const saved = await dbGetTapa(d.id);
                if (saved) d.tapa = saved;
            }
        }

        // Paso 3: Subir el resultado mezclado al Gist (sin tapas base64)
        const discosParaGist = merged.map(d => {
            const { tapa, ...rest } = d;
            return rest;
        });
        const payload = JSON.stringify({
            discos: discosParaGist,
            eliminados: eliminados,
            ultimaSync: new Date().toISOString()
        });

        const putResp = await fetch(`https://api.github.com/gists/${gistId}`, {
            method: 'PATCH',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                files: {
                    'discos.json': { content: payload }
                }
            })
        });

        if (!putResp.ok) throw new Error(`Error subiendo: ${putResp.status}`);

        // Paso 4: Guardar localmente (tapas a IndexedDB, datos sin tapa a localStorage)
        discos = merged;
        guardarDiscos();
        renderAll();

        // Paso 5: Re-descargar tapas faltantes de Discogs en background
        // Incluye tapas remotas (http): pueden expirar, se reintentan a base64
        const sinTapa = merged.filter(d => (!d.tapa || d.tapa.startsWith('http')) && d.discogsUrl);
        const dToken = localStorage.getItem('discogs_token') || '';
        const dAuth = dToken ? `?token=${dToken}` : '';
        let tapasOk = 0, tapasFallidas = 0;
        if (sinTapa.length > 0) {
            updateSyncStatus(`Sync OK — descargando ${sinTapa.length} tapas...`, 'ok');
            for (let i = 0; i < sinTapa.length; i++) {
                const d = sinTapa[i];
                let ok = false;
                for (let intento = 0; intento < 3 && !ok; intento++) {
                    try {
                        const info = extraerIdDiscogs(d.discogsUrl);
                        if (!info) break;
                        const typePath = info.tipo === 'master' ? 'masters' : 'releases';
                        const apiUrl = `https://api.discogs.com/${typePath}/${info.id}`;
                        const resp = await fetch(apiUrl + dAuth, {
                            headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
                        });
                        if (resp.status === 429) {
                            console.warn('Rate limited, esperando 5s y reintentando...');
                            await esperar(5000);
                            continue;
                        }
                        if (!resp.ok) break;
                        let data = await resp.json();
                        // Si no tiene imágenes y es release, intentar con el master
                        if ((!data.images || data.images.length === 0) && data.master_id) {
                            const mResp = await fetch(`https://api.discogs.com/masters/${data.master_id}${dAuth}`, {
                                headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
                            });
                            if (mResp.ok) data = await mResp.json();
                        }
                        if (data.images && data.images.length > 0) {
                            const img = data.images.find(img => img.type === 'primary') || data.images[0];
                            d.tapaUrl = img.uri;
                            const tapaUrl = await descargarTapa(img.uri);
                            if (tapaUrl) {
                                d.tapa = tapaUrl;
                                if (tapaUrl.startsWith('data:')) await dbSetTapa(d.id, tapaUrl);
                                ok = true;
                            } else break;
                        } else break;
                    } catch (e) { break; }
                }
                if (ok) tapasOk++; else tapasFallidas++;
                if (i < sinTapa.length - 1) await esperar(1200);
            }
            renderAll();
            updateSyncStatus(
                `Sync OK (${merged.length} discos, ${tapasOk} tapas)` +
                (tapasFallidas ? ` — ${tapasFallidas} pendientes, reintentá con sync` : ''), 'ok');
        }

        localStorage.setItem('sync_last', new Date().toISOString());
        updateSyncLast();
        if (sinTapa.length === 0) {
            updateSyncStatus(`Sync OK (${merged.length} discos)`, 'ok');
        }
    } catch (err) {
        console.error('Sync error:', err);
        updateSyncStatus('Error: ' + err.message, 'error');
    } finally {
        if (icon) icon.classList.remove('syncing');
    }
}

async function syncToGist() {
    const { token, gistId } = getSyncConfig();
    if (!token || !gistId) {
        updateSyncStatus('Configurá token y Gist ID', 'error');
        return;
    }

    const icon = document.getElementById('sync-icon');
    if (icon) icon.classList.add('syncing');

    try {
        const discos = JSON.parse(localStorage.getItem(APP_KEY) || '[]');
        const discosLimpios = discos.map(d => {
            const { tapa, ...rest } = d;
            return rest;
        });
        const payload = JSON.stringify({
            discos: discosLimpios,
            eliminados: getDeletedIds(),
            ultimaSync: new Date().toISOString()
        });

        const resp = await fetch(`https://api.github.com/gists/${gistId}`, {
            method: 'PATCH',
            headers: {
                'Authorization': `token ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                files: {
                    'discos.json': { content: payload }
                }
            })
        });

        if (!resp.ok) throw new Error(`Error ${resp.status}`);
        
        localStorage.setItem('sync_last', new Date().toISOString());
        updateSyncLast();
        updateSyncStatus('Sync OK', 'ok');
    } catch (err) {
        console.error('Sync error:', err);
        updateSyncStatus('Error: ' + err.message, 'error');
    } finally {
        if (icon) icon.classList.remove('syncing');
    }
}

// Event listeners del modal de sync
document.getElementById('btn-sync')?.addEventListener('click', () => {
    document.getElementById('modal-sync').classList.remove('hidden');
    const { token, gistId } = getSyncConfig();
    document.getElementById('sync-token').value = token;
    document.getElementById('sync-gist-id').value = gistId;
    updateSyncLast();
});

document.getElementById('btn-sync-save')?.addEventListener('click', () => {
    const token = document.getElementById('sync-token').value.trim();
    const gistId = document.getElementById('sync-gist-id').value.trim();
    if (!token || !gistId) {
        updateSyncStatus('Completá ambos campos', 'error');
        return;
    }
    saveSyncConfig(token, gistId);
    updateSyncStatus('Configuración guardada', 'ok');
});

document.getElementById('btn-sync-now')?.addEventListener('click', () => {
    console.log('Sync button clicked on mobile');
    syncFromGist();
});

// Cerrar modales con botón ×
document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close');
        document.getElementById(modalId)?.classList.add('hidden');
    });
});

// ============================================
// CATÁLOGO PÚBLICO (Gist público + catalogo.html)
// ============================================
// El catálogo es una página aparte (catalogo.html) que solo lee un Gist
// PÚBLICO con datos mínimos. Nunca usa tu Gist privado ni expone token.

const CAT_GIST_KEY = 'catalogo_gist_id';
const CAT_IG_KEY = 'catalogo_instagram';
const CAT_INSTAGRAM_DEFAULT = '_pablobyte';

function getCatalogConfig() {
    return {
        gistId: localStorage.getItem(CAT_GIST_KEY) || '',
        instagram: localStorage.getItem(CAT_IG_KEY) || CAT_INSTAGRAM_DEFAULT
    };
}

function updateCatalogStatus(msg, type) {
    const el = document.getElementById('catalog-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'sync-status ' + (type || '');
}

function updateCatalogUI() {
    const { gistId } = getCatalogConfig();
    const publicarBtn = document.getElementById('btn-catalog-publish');
    const ocultarBtn = document.getElementById('btn-catalog-hide');
    const igInput = document.getElementById('catalog-instagram');
    if (igInput && !igInput.value.trim()) igInput.value = getCatalogConfig().instagram;
    if (publicarBtn) publicarBtn.textContent = gistId ? '📢 Actualizar catálogo' : '📢 Publicar catálogo';
    if (ocultarBtn) ocultarBtn.classList.toggle('hidden', !gistId);
}

// Armado del JSON público: SOLO lo que querés mostrar.
// - reseña personal NUNCA se publica
// - notas (dato curioso de Discogs) sí, son públicas de origen
// - estado/estadoTapa/insert solo si está en venta (o si ya se vendió)
// - tapa: URL de Discogs vía proxy (nada de base64, nada de espacio)
function construirCatalogoJSON() {
    const { instagram } = getCatalogConfig();
    const hoy = Date.now();
    const discosPublicos = discos
        .filter(d => !d.catOculto)
        .map(d => {
            const anio = d.fecha ? d.fecha.split('-')[0] : '';
            let tapa = null;
            if (d.tapaUrl) {
                tapa = `https://images.weserv.nl/?url=${encodeURIComponent(d.tapaUrl)}&w=480&h=480&fit=contain&output=webp&q=80`;
            } else if (d.tapa && d.tapa.startsWith('http')) {
                tapa = `https://images.weserv.nl/?url=${encodeURIComponent(d.tapa)}&w=480&h=480&fit=contain&output=webp&q=80`;
            }
            const obj = {
                artista: d.artista || '',
                album: d.album || '',
                formato: d.formato || '',
                formatoDetalle: d.formatoDetalle || '',
                anio,
                fecha: d.fecha || '',
                anioEdicion: d.anioEdicion || '',
                sello: d.sello || '',
                genero: d.genero || '',
                catalogo: d.catalogo || '',
                runout: d.runout || '',
                barcode: d.barcode || '',
                sidMastering: d.sidMastering || '',
                sidMould: d.sidMould || '',
                notas: d.notas || '',
                discogsUrl: d.discogsUrl || '',
                spotifyUrl: d.spotifyUrl || '',
                youtubeUrl: d.youtubeUrl || '',
                mostrarSpotify: d.mostrarSpotify !== false,
                mostrarYouTube: d.mostrarYouTube === true,
                tapa
            };
            // Un disco vendido NUNCA se publica como "en venta"
            if (d.enVenta && !d.vendido) {
                obj.enVenta = true;
                obj.precioUsd = d.precioUsd || '';
                const blueCatalogo = cotizacionBlue || d.cotizacionBlue || '';
                obj.cotizacionBlue = blueCatalogo;
                obj.precioArs = (d.precioUsd && blueCatalogo) ? Math.round(d.precioUsd * blueCatalogo) : '';
                obj.estado = d.estado || '';
                obj.estadoTapa = d.estadoTapa || '';
                obj.tieneInsert = d.tieneInsert || '';
            }
            if (d.vendido) {
                // Marca de vendido: la condición viaja como constancia, sin precio
                obj.vendido = true;
                obj.estado = d.estado || '';
                obj.estadoTapa = d.estadoTapa || '';
                obj.tieneInsert = d.tieneInsert || '';
            }
            // Tracklist: solo viaja si hay canciones cargadas
            if (d.canciones && d.canciones.trim()) {
                obj.canciones = d.canciones;
                obj.mostrarCanciones = d.mostrarCanciones !== false;
            }
            if (d.fechaAgregado && (hoy - new Date(d.fechaAgregado).getTime()) < 30 * 24 * 3600 * 1000) {
                obj.nuevo = true;
            }
            obj.fechaAgregado = d.fechaAgregado || '';
            return obj;
        });
    return JSON.stringify({
        version: 1,
        instagram,
        actualizado: new Date().toISOString(),
        total: discosPublicos.length,
        discos: discosPublicos
    }, null, 1);
}

// v0.9.33 — Busca la URL de tapa en una CADENA de fuentes:
//   1) Discogs (la edición exacta, con reintentos por rate limit)
//   2) Wikipedia (español, luego inglés)
//   3) iTunes (imágenes oficiales de Apple, sin clave)
// Si ninguna tiene imagen, marca el disco como tapaFallida para no
// volver a buscarlo en cada publicación. El botón "🔄 Reintentar
// tapas fallidas" de la ventana de publicar limpia esa marca.
// Muestra el contador "X de Y" en el estado mientras trabaja.
async function completarTapaUrls(faltantes, etiqueta = 'Buscando tapas') {
    const dToken = localStorage.getItem('discogs_token') || '';
    const dAuth = dToken ? `?token=${dToken}` : '';
    const pedirDiscogs = (path) => fetch(`https://api.discogs.com/${path}${dAuth}`, {
        headers: { 'User-Agent': 'DiscosApp/1.0 (discos-app)' }
    });
    let ok = 0;
    for (let i = 0; i < faltantes.length; i++) {
        const d = faltantes[i];
        updateCatalogStatus(
            `${etiqueta}… ${i + 1} de ${faltantes.length} — ${d.artista || ''} ${d.album || ''}`.trim(), 'ok');
        let tope429 = false;
        let url = '';

        // --- Fuente 1: Discogs (hasta 3 intentos) ---
        for (let intento = 0; intento < 3; intento++) {
            if (intento > 0) await esperar(tope429 ? 10000 : 2500);
            tope429 = false;
            try {
                const info = extraerIdDiscogs(d.discogsUrl);
                if (!info) break;
                const typePath = info.tipo === 'master' ? 'masters' : 'releases';
                const resp = await pedirDiscogs(`${typePath}/${info.id}`);
                if (resp.status === 429) { tope429 = true; continue; }
                if (!resp.ok) break; // 404 u otro: reintentar no ayuda
                let data = await resp.json();
                if ((!data.images || data.images.length === 0) && data.master_id) {
                    const mResp = await pedirDiscogs(`masters/${data.master_id}`);
                    if (mResp.ok) data = await mResp.json();
                }
                if (data.images && data.images.length > 0) {
                    const img = data.images.find(x => x.type === 'primary') || data.images[0];
                    url = img.uri;
                }
                break;
            } catch (e) { /* error de red: el próximo intento lo reintenta */ }
        }

        // --- Fuente 2: Wikipedia (español, luego inglés) ---
        if (!url) url = await tapaDeWikipedia(d.artista, d.album);

        // --- Fuente 3: iTunes ---
        if (!url) url = await tapaDeiTunes(d.artista, d.album);

        if (url) {
            d.tapaUrl = url;
            d.tapaFallida = false;
            guardarDiscos();
            ok++;
        } else if (!tope429) {
            // Ninguna fuente tiene imagen y no fue problema del rate limit:
            // queda memorizado para no volver a buscarlo a cada publicación
            d.tapaFallida = true;
            guardarDiscos();
        }
        if (i < faltantes.length - 1) await esperar(1600);
    }
    return ok;
}

// Fuente 2: imagen principal de Wikipedia (la de la infobox, que en los
// artículos de álbumes suele ser la tapa). Busca en español y en inglés.
async function tapaDeWikipedia(artista, album) {
    if (!artista || !album) return '';
    const busquedas = [
        `${album} ${artista}`,
        `${album} (álbum) ${artista}`,
        `${album} (album) ${artista}`
    ];
    for (const q of busquedas) {
        for (const lang of ['es', 'en']) {
            try {
                const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=600&redirects=1`;
                const resp = await fetch(u);
                if (!resp.ok) continue;
                const data = await resp.json();
                const pages = data && data.query && data.query.pages;
                if (!pages) continue;
                const norm = s => (s || '').toLowerCase().normalize('NFD')
                    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
                const alb = norm(album);
                for (const page of Object.values(pages)) {
                    const src = page && page.thumbnail && page.thumbnail.source;
                    if (!src || !/upload\.wikimedia\.org/.test(src)) continue;
                    // Seguridad: el título del artículo debe referirse al álbum,
                    // no a una foto de personas relacionadas (falsos positivos
                    // como "Ricardo Mollo" cuando se busca un álbum de Sumo)
                    const tit = norm(page.title);
                    const relacionado = alb.length >= 4 &&
                        (tit.includes(alb) || alb.includes(tit) ||
                         alb.split(' ').some(p => p.length >= 4 && tit.includes(p)));
                    if (relacionado) return src;
                }
            } catch (e) { /* sin conexión: pasa a la siguiente */ }
        }
    }
    return '';
}

// Fuente 3: iTunes (imágenes oficiales de Apple, sin clave, cuadradas).
// Prefiere coincidencia exacta de artista + álbum, si no la más cercana.
async function tapaDeiTunes(artista, album) {
    if (!artista || !album) return '';
    try {
        const q = encodeURIComponent(`${artista} ${album}`);
        const resp = await fetch(`https://itunes.apple.com/search?term=${q}&entity=album&limit=5`);
        if (!resp.ok) return '';
        const data = await resp.json();
        const norm = s => (s || '').toLowerCase().normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
        const a = norm(artista), al = norm(album);
        const resultados = (data.results || []).filter(r => r.artworkUrl100);
        let mejor = resultados.find(r => norm(r.artistName) === a && norm(r.collectionName) === al);
        if (!mejor) mejor = resultados.find(r => norm(r.collectionName).includes(al));
        if (!mejor) mejor = resultados[0];
        if (mejor) {
            // Pide 600x600 en vez del thumbnail de 100x100
            return mejor.artworkUrl100.replace(/\/\d+x\d+bb\.jpe?g$/, '/600x600bb.jpg');
        }
    } catch (e) { /* sin conexión */ }
    return '';
}

// v0.9.47 — busca el gist del catálogo que ya existe (el más reciente)
// para reutilizarlo en vez de crear una copia nueva cada vez que se
// publica. Antes cada publicación podía crear un Gist distinto y la
// página del catálogo quedaba apuntando a una copia vieja.
async function buscarGistCatalogo(token) {
    try {
        const r = await fetch('https://api.github.com/gists?per_page=100', {
            headers: { 'Authorization': `token ${token}` }
        });
        if (!r.ok) return '';
        const gists = await r.json();
        const cats = (Array.isArray(gists) ? gists : [])
            .filter(g => g.files && g.files['catalogo.json']);
        cats.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        return cats.length ? cats[0].id : '';
    } catch (e) { return ''; }
}

async function publicarCatalogo() {
    const { token } = getSyncConfig();
    if (!token) {
        updateCatalogStatus('Configurá primero el token en Sync', 'error');
        return;
    }
    const igInput = document.getElementById('catalog-instagram');
    if (igInput && igInput.value.trim()) {
        localStorage.setItem(CAT_IG_KEY, igInput.value.trim().replace(/^@/, ''));
    }

    const btn = document.getElementById('btn-catalog-publish');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Publicando...'; }

    try {
        // v0.9.33 — Se publica PRIMERO el JSON con lo que hay ahora
        // (aparece al instante en el catálogo) y recién después se buscan
        // las tapas faltantes en segundo plano. Si aparecen imágenes
        // nuevas se vuelve a publicar solo. Así el botón no se queda
        // colgado minutos sin subir nada.
        updateCatalogStatus('Publicando catálogo...', 'ok');
        const payload = construirCatalogoJSON();

        const { gistId } = getCatalogConfig();
        const patchGist = (id) => fetch(`https://api.github.com/gists/${id}`, {
            method: 'PATCH',
            headers: { 'Authorization': `token ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: { 'catalogo.json': { content: payload } } })
        });
        const crearGist = () => fetch('https://api.github.com/gists', {
            method: 'POST',
            headers: { 'Authorization': `token ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                description: 'Catálogo público de discos',
                public: true,
                files: { 'catalogo.json': { content: payload } }
            })
        });

        let resp = null;
        if (gistId) resp = await patchGist(gistId);
        // v0.9.47 — si no hay gist guardado, está borrado (404) o el patch
        // falla: buscar el gist del catálogo que ya existe (el más reciente)
        // y reutilizarlo. Solo si no hay ninguno se crea una copia nueva.
        if (!resp || !resp.ok) {
            if (resp && resp.status === 404) localStorage.removeItem(CAT_GIST_KEY);
            const existente = await buscarGistCatalogo(token);
            const idUsar = existente || gistId;
            if (idUsar) resp = await patchGist(idUsar);
            if (!resp || !resp.ok) resp = await crearGist();
        }
        if (!resp.ok) throw new Error(`GitHub ${resp.status}`);
        const data = await resp.json();
        localStorage.setItem(CAT_GIST_KEY, data.id);

        const link = document.getElementById('catalog-link');
        if (link) {
            link.href = 'https://pablobyteok.github.io/mis-discos-app/catalogo.html';
            link.classList.remove('hidden');
        }

        // 2) Buscar tapas faltantes (Discogs → Wikipedia → iTunes),
        //    salteando las que ya se sabe que no existen (tapaFallida)
        const faltanTapas = () => discos.filter(d =>
            !d.catOculto && !d.tapaUrl && d.discogsUrl && !d.tapaFallida);
        let encontradas = 0;
        const primerPaso = faltanTapas();
        if (primerPaso.length > 0) {
            encontradas += await completarTapaUrls(primerPaso, 'Buscando tapas');
            // Segunda pasada a los que fallaron por rate limit o corte de red
            const quedan = faltanTapas();
            if (quedan.length > 0 && quedan.length < primerPaso.length) {
                updateCatalogStatus(`Reintentando ${quedan.length} tapas...`, 'ok');
                await esperar(15000);
                encontradas += await completarTapaUrls(quedan, 'Reintentando tapas');
            }
        }

        // 3) Si aparecieron tapas nuevas, se vuelve a publicar solo
        if (encontradas > 0) {
            updateCatalogStatus(`Actualizando catálogo con ${encontradas} tapa(s) nueva(s)...`, 'ok');
            const actualGistId = getCatalogConfig().gistId;
            if (actualGistId) {
                const resp2 = await fetch(`https://api.github.com/gists/${actualGistId}`, {
                    method: 'PATCH',
                    headers: { 'Authorization': `token ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ files: { 'catalogo.json': { content: construirCatalogoJSON() } } })
                });
                if (!resp2.ok && resp2.status !== 404) throw new Error(`GitHub ${resp2.status}`);
            }
        }

        // 4) Status honesto: si quedaron discos sin imagen, avisa con el
        //    número y los detalles (antes decía "publicado" a ciegas)
        const sinImagen = JSON.parse(construirCatalogoJSON()).discos.filter(x => !x.tapa).length;
        const fallidas = discos.filter(d => !d.catOculto && d.tapaFallida).length;
        let aviso = '';
        if (sinImagen > 0) {
            aviso = ` — ⚠ ${sinImagen} sin tapa`;
            if (fallidas > 0) aviso += ` (${fallidas} sin imagen en Discogs/Wikipedia/iTunes)`;
            aviso += ': subiles imagen desde la edición del disco';
        }
        updateCatalogStatus(`✅ Catálogo publicado (${construirConteo()} discos visibles)${aviso}`, 'ok');
        updateCatalogUI();
        mostrarBotonReintentar();
    } catch (err) {
        console.error('Error publicando catálogo:', err);
        updateCatalogStatus('Error: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; updateCatalogUI(); }
    }
}

// v0.9.33 — Limpia la memoria de tapas que no se encontraron en
// Discogs/Wikipedia/iTunes y vuelve a buscarlas + publicar.
async function reintentarTapasFallidas() {
    const fallidos = discos.filter(d => !d.catOculto && d.tapaFallida);
    if (fallidos.length === 0) { mostrarBotonReintentar(); return; }
    fallidos.forEach(d => { d.tapaFallida = false; });
    guardarDiscos();
    await publicarCatalogo();
}

// Muestra/oculta el botón "🔄 Reintentar tapas fallidas" según cuántos
// discos queden memorizados como sin imagen en las 3 fuentes.
function mostrarBotonReintentar() {
    const b = document.getElementById('btn-catalog-retry');
    if (!b) return;
    const fallidos = discos.filter(d => !d.catOculto && d.tapaFallida).length;
    b.classList.toggle('hidden', fallidos === 0);
    b.textContent = `🔄 Reintentar tapas fallidas (${fallidos})`;
}

function construirConteo() {
    return discos.filter(d => !d.catOculto).length;
}

async function ocultarCatalogo() {
    const { gistId } = getCatalogConfig();
    if (!gistId) return;
    if (!confirm('¿Ocultar el catálogo? Nadie podrá verlo hasta que lo publiques de nuevo.')) return;
    const { token } = getSyncConfig();
    const btn = document.getElementById('btn-catalog-hide');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Ocultando...'; }
    try {
        const resp = await fetch(`https://api.github.com/gists/${gistId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `token ${token}` }
        });
        if (!resp.ok && resp.status !== 404) throw new Error(`GitHub ${resp.status}`);
        localStorage.removeItem(CAT_GIST_KEY);
        updateCatalogStatus('🙈 Catálogo oculto — nadie puede verlo', 'ok');
        updateCatalogUI();
    } catch (err) {
        console.error('Error ocultando catálogo:', err);
        updateCatalogStatus('Error: ' + err.message, 'error');
    } finally {
        if (btn) { btn.disabled = false; updateCatalogUI(); }
    }
}

document.getElementById('btn-catalog')?.addEventListener('click', () => {
    document.getElementById('modal-catalog').classList.remove('hidden');
    updateCatalogUI();
    mostrarBotonReintentar();
    updateCatalogStatus('');
});
document.getElementById('btn-catalog-publish')?.addEventListener('click', publicarCatalogo);
document.getElementById('btn-catalog-hide')?.addEventListener('click', ocultarCatalogo);
document.getElementById('btn-catalog-retry')?.addEventListener('click', reintentarTapasFallidas);

function investigarEdicion(d, btn) {
    if (!d.artista || !d.album) {
        alert('Completá artista y álbum primero');
        return;
    }
    const extras = [];
    if (d.sello) extras.push(`sello ${d.sello}`);
    if (d.catalogo) extras.push(`catálogo ${d.catalogo}`);
    if (d.barcode) extras.push(`código de barras ${d.barcode}`);
    if (d.runout) extras.push(`matriz ${d.runout}`);
    if (d.sidMastering) extras.push(`SID mastering ${d.sidMastering}`);
    if (d.sidMould) extras.push(`SID molde ${d.sidMould}`);
    if (d.anioEdicion) extras.push(`edición ${d.anioEdicion}`);

    window.open(`https://www.google.com/search?q=${encodeURIComponent(
        `Fecha exacta de lanzamiento del álbum "${d.album}" de ${d.artista}`
        + (extras.length ? `. Datos de mi edición: ${extras.join('; ')}.` : '')
        + ` Si hay varias ediciones por país, indicame a cuál corresponde y la fuente.`)}&udm=50`, '_blank');

    const prompt = `¿Cuál es la fecha exacta de lanzamiento (día, mes y año) del álbum "${d.album}" de ${d.artista}?`
        + (extras.length ? ` Datos de mi edición: ${extras.join('; ')}.` : '')
        + ` Si hay varias ediciones por país, indicame a cuál corresponde y la fuente.`;
    if (navigator.clipboard) {
        navigator.clipboard.writeText(prompt).catch(() => {});
    }
    const original = btn.textContent;
    btn.textContent = '¡Pregunta copiada! Pegala en Gemini';
    setTimeout(() => { btn.textContent = original; }, 3000);
}

document.getElementById('btn-investigar-fecha')?.addEventListener('click', () => {
    const g = id => (document.getElementById(id)?.value || '').trim();
    investigarEdicion({
        artista: g('artista'), album: g('album'), sello: g('sello'),
        catalogo: g('catalogo'), barcode: g('barcode'), runout: g('runout'),
        sidMastering: g('sid-mastering'), sidMould: g('sid-mould'),
        anioEdicion: g('anio-edicion')
    }, document.getElementById('btn-investigar-fecha'));
});

// ============================================
// GUÍA VISUAL: BRILLO DE PRÓXIMO PASO + CRUZ LIMPIAR
// ============================================

function bindGlow(inputIds, btn, check) {
    if (!btn) return;
    const update = () => btn.classList.toggle('btn-glow', !!check());
    inputIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', update);
    });
    update();
}

// Secciones que invitan a abrirse tras carga automática
function invitarSecciones() {
    ['datos-details', 'edicion-details'].forEach(id =>
        document.getElementById(id)?.classList.add('section-glow'));
}

function initGuiaVisual() {
    ['datos-details', 'edicion-details'].forEach(id => {
        document.getElementById(id)?.addEventListener('toggle', e => {
            if (e.target.open) e.target.classList.remove('section-glow');
        });
    });
    const val = id => (document.getElementById(id)?.value || '').trim();    bindGlow(['search-artista', 'search-album'],
        document.getElementById('btn-search-wiki'),
        () => val('search-artista') && val('search-album'));
    bindGlow(['discogs-url'],
        document.getElementById('btn-fetch-discogs'),
        () => val('discogs-url'));
    bindGlow(['discogs-search-value'],
        document.getElementById('btn-discogs-search'),
        () => val('discogs-search-value'));
    bindGlow(['artista', 'album', 'fecha'],
        elements.form.querySelector('button[type="submit"]'),
        () => val('artista') && val('album') && val('fecha'));
    document.getElementById('fecha')?.addEventListener('change', () =>
        elements.form.querySelector('button[type="submit"]')
            .classList.toggle('btn-glow', !!(val('artista') && val('album') && val('fecha'))));

    const clearIds = ['buscar-coleccion', 'search-artista', 'search-album',
        'discogs-url', 'discogs-search-value', 'discogs-search-artist',
        'discogs-search-album', 'discogs-search-year',
        'discogs-search-sid-mastering', 'discogs-search-sid-mould',
        'artista', 'album', 'sello', 'genero', 'formato-detalle',
        'runout', 'catalogo', 'barcode', 'sid-mastering', 'sid-mould',
        'discogs-url-edit'];
    clearIds.forEach(id => {
        const input = document.getElementById(id);
        if (!input || input.parentElement.classList.contains('clear-wrap')) return;
        const wrap = document.createElement('span');
        wrap.className = 'clear-wrap';
        input.parentElement.insertBefore(wrap, input);
        wrap.appendChild(input);
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'clear-x';
        x.textContent = '✕';
        x.title = 'Borrar';
        x.addEventListener('click', () => {
            input.value = '';
            input.focus();
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        wrap.appendChild(x);
        input.addEventListener('input', () =>
            wrap.classList.toggle('has-text', !!input.value));
        if (input.value) wrap.classList.add('has-text');
    });
}

// ============================================
// INICIALIZACIÓN
// ============================================

async function init() {
    initAudio();
    initNavigation();
    cargarCotizacionGuardada();
    mostrarCotizacion();
    fetchCotizacionBlue();

    await loadTapasFromDB();

    document.querySelectorAll('.screen').forEach(s => {
        if (!s.classList.contains('active')) {
            s.style.display = 'none';
        }
    });

    renderAll();
    verificarPermisosNotificacion();
    verificarNotificacionesHoy();
    initGuiaVisual();
}

if (checkLogin()) {
    init();
}
