// ============================================================
// Servicio de Mails Explora — Codigo.gs
// Proyecto de Apps Script PROPIEDAD DE plataforma@explora.com.ar
// ============================================================
//
// v1 — 02/12/2026
//
// SÍNTOMA
//   El 01/12/2026 a las 17:20 y el 02/12 a la mañana todos los mails del
//   "Portal Explora API" fallaron con "Servicio solicitado demasiadas veces
//   en un mismo día: email". Ya había pasado el 15-16/11.
//
// CAUSA RAÍZ
//   La API corre con explora.portal.ops@gmail.com (cuenta Gmail común): la
//   cuota de MailApp es de 100 DESTINATARIOS por día, en ventana móvil de 24 h,
//   y es de la cuenta que EJECUTA el script, no del remitente. Agravantes:
//   eventos repetidos (OV-2892 disparó 9 confirmaciones en 8 minutos) y los
//   mails fallidos no se reintentaban nunca.
//
// QUÉ HACE ESTE PROYECTO
//   1. Recibe por POST {secreto, destino, asunto, cuerpo} y manda el mail
//      con la cuota de plataforma@ (Workspace: 1.500 destinatarios/día).
//   2. Destinatarios sin repetidos.
//   3. Anti-duplicado: el mismo destino + asunto + cuerpo dentro de
//      VENTANA_DUPLICADO_SEG no se vuelve a mandar.
//   4. Si no alcanza la cuota o el envío falla, el mail queda PENDIENTE en
//      la hoja "Mails" y un trigger horario lo reintenta. No se pierde nada.
//   5. Registro de todo en la hoja "Mails" (enviado, duplicado, pendiente,
//      reenviado).
//   6. {accion:'health'} devuelve cuota restante y cantidad de pendientes.
//
// LIMITACIONES CONOCIDAS
//   - El anti-duplicado usa CacheService: es "mejor esfuerzo", no garantía
//     absoluta ante dos pedidos simultáneos exactos.
//   - El reintento es horario: un mail encolado puede tardar hasta 1 h.
//
// VERIFICACIÓN
//   Ver los pasos de puesta en marcha (configurar(), health, prueba desde la API).
// ============================================================

var NOMBRE_REMITENTE      = 'Portal Explora';
var VENTANA_DUPLICADO_SEG = 120;  // [3]
var MARGEN_CUOTA          = 20;   // [4] se deja este colchón sin usar
var NOMBRE_HOJA           = 'Mails';
var ENCABEZADO = ['fecha', 'destino', 'cantidad', 'asunto', 'estado', 'intentos', 'ultimo_error', 'cuerpo'];
var COL = { fecha: 1, destino: 2, cantidad: 3, asunto: 4, estado: 5, intentos: 6, error: 7, cuerpo: 8 };


/* ============================================================
 * Entrada HTTP
 * ========================================================= */

function doPost(e) {
  var r;
  try {
    var data = JSON.parse(e.postData.contents);
    var secreto = PropertiesService.getScriptProperties().getProperty('SECRETO');

    if (!secreto || data.secreto !== secreto) {
      return json({ ok: false, error: 'no autorizado' });
    }

    // [6]
    if (data.accion === 'health') {
      return json({ ok: true, cuota: MailApp.getRemainingDailyQuota(), pendientes: contarPendientes() });
    }

    r = procesar(data.destino, data.asunto, data.cuerpo);
  } catch (err) {
    r = { ok: false, error: String(err) };
  }
  return json(r);
}

function doGet() {
  return json({ ok: true, servicio: 'mails-explora' });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}


/* ============================================================
 * Envío
 * ========================================================= */

function procesar(destino, asunto, cuerpo) {
  var lista = limpiarDestinos(destino);  // [2]
  if (!lista.length) return { ok: false, error: 'sin destinatarios' };
  if (!asunto)       return { ok: false, error: 'sin asunto' };

  var destinoLimpio = lista.join(',');

  // [3]
  var cache = CacheService.getScriptCache();
  var clave = claveDuplicado(destinoLimpio, asunto, cuerpo);
  if (cache.get(clave)) {
    registrar(destinoLimpio, lista.length, asunto, 'duplicado', 0, '', '');
    return { ok: true, estado: 'duplicado' };
  }
  cache.put(clave, '1', VENTANA_DUPLICADO_SEG);

  // [4]
  if (MailApp.getRemainingDailyQuota() - lista.length < MARGEN_CUOTA) {
    registrar(destinoLimpio, lista.length, asunto, 'pendiente', 0, 'cuota insuficiente', cuerpo);
    return { ok: true, estado: 'pendiente', motivo: 'cuota insuficiente' };
  }

  try {
    MailApp.sendEmail({ to: destinoLimpio, subject: asunto, body: cuerpo || '', name: NOMBRE_REMITENTE });
    registrar(destinoLimpio, lista.length, asunto, 'enviado', 1, '', '');
    return { ok: true, estado: 'enviado' };
  } catch (err) {
    registrar(destinoLimpio, lista.length, asunto, 'pendiente', 1, String(err), cuerpo);
    return { ok: true, estado: 'pendiente', motivo: String(err) };
  }
}

function limpiarDestinos(destino) {
  var crudos = Array.isArray(destino) ? destino : String(destino || '').split(',');
  var vistos = {};
  var limpia = [];
  for (var i = 0; i < crudos.length; i++) {
    var d = String(crudos[i] || '').trim().toLowerCase();
    if (d && d.indexOf('@') > 0 && !vistos[d]) { vistos[d] = true; limpia.push(d); }
  }
  return limpia;
}

function claveDuplicado(destino, asunto, cuerpo) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    destino + '|' + asunto + '|' + (cuerpo || ''), Utilities.Charset.UTF_8);
  return 'm_' + Utilities.base64EncodeWebSafe(bytes);
}


/* ============================================================
 * Reintento (trigger horario)
 * ========================================================= */

function reintentarPendientes() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    var hoja = hojaMails();
    var n = hoja.getLastRow() - 1;
    if (n < 1) return;
    var filas = hoja.getRange(2, 1, n, ENCABEZADO.length).getValues();

    for (var i = 0; i < filas.length; i++) {
      var f = filas[i];
      if (f[COL.estado - 1] !== 'pendiente') continue;

      var cant = Number(f[COL.cantidad - 1]) || 1;
      if (MailApp.getRemainingDailyQuota() - cant < MARGEN_CUOTA) break;  // sin cuota: sigue en la próxima hora

      var nroFila = i + 2;
      var intentos = (Number(f[COL.intentos - 1]) || 0) + 1;
      try {
        MailApp.sendEmail({ to: f[COL.destino - 1], subject: f[COL.asunto - 1], body: f[COL.cuerpo - 1], name: NOMBRE_REMITENTE });
        hoja.getRange(nroFila, COL.estado, 1, 4).setValues([['reenviado', intentos, '', '']]);  // se borra el cuerpo
      } catch (err) {
        hoja.getRange(nroFila, COL.intentos, 1, 2).setValues([[intentos, String(err)]]);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function contarPendientes() {
  var hoja = hojaMails();
  var n = hoja.getLastRow() - 1;
  if (n < 1) return 0;
  var estados = hoja.getRange(2, COL.estado, n, 1).getValues();
  var c = 0;
  for (var i = 0; i < estados.length; i++) if (estados[i][0] === 'pendiente') c++;
  return c;
}


/* ============================================================
 * Registro
 * ========================================================= */

function hojaMails() {
  var id = PropertiesService.getScriptProperties().getProperty('HOJA_ID');
  if (!id) throw new Error('Falta HOJA_ID: ejecutar configurar()');
  return SpreadsheetApp.openById(id).getSheetByName(NOMBRE_HOJA);
}

function registrar(destino, cantidad, asunto, estado, intentos, error, cuerpo) {
  hojaMails().appendRow([new Date(), destino, cantidad, asunto, estado, intentos, error, cuerpo || '']);
}


/* ============================================================
 * Puesta en marcha — ejecutar UNA vez desde el editor
 * ========================================================= */

function configurar() {
  var props = PropertiesService.getScriptProperties();

  if (!props.getProperty('SECRETO')) {
    props.setProperty('SECRETO', Utilities.getUuid() + Utilities.getUuid());
  }

  if (!props.getProperty('HOJA_ID')) {
    var ss = SpreadsheetApp.create('Servicio de Mails Explora — Registro');
    var hoja = ss.getSheets()[0];
    hoja.setName(NOMBRE_HOJA);
    hoja.appendRow(ENCABEZADO);
    hoja.setFrozenRows(1);
    props.setProperty('HOJA_ID', ss.getId());
  }

  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'reintentarPendientes') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('reintentarPendientes').timeBased().everyHours(1).create();

  Logger.log('Cuenta: ' + Session.getEffectiveUser().getEmail());
  Logger.log('Cuota restante: ' + MailApp.getRemainingDailyQuota());
  Logger.log('Hoja de registro: https://docs.google.com/spreadsheets/d/' + props.getProperty('HOJA_ID'));
  Logger.log('SECRETO (copiar a la API como MAIL_SECRETO): ' + props.getProperty('SECRETO'));
}
