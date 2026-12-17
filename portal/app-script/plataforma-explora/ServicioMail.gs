// ============================================================
// ServicioMail.gs — Portal Explora API (explora.portal.ops@gmail.com)
// ============================================================
//
// v1 — 02/12/2026
//
// QUÉ ES
//   Reemplaza a MailApp.sendEmail dentro de enviarMail() (Notificaciones.gs).
//   La API ya no manda mails con su propia cuota (Gmail común: 100
//   destinatarios/día): se los pasa al "Servicio de Mails Explora", que corre
//   como plataforma@explora.com.ar con cuota Workspace, deduplica, registra y
//   reintenta.
//
// CONFIGURACIÓN (Propiedades del script de ESTE proyecto)
//   MAIL_URL     URL /exec de la aplicación web del servicio
//   MAIL_SECRETO el SECRETO que muestra configurar() en el servicio
//
// COMPORTAMIENTO
//   - Si el servicio responde ok (enviado, duplicado o pendiente) no lanza
//     error: el mail está enviado o en cola de reintento.
//   - Si no hay respuesta válida o el servicio rechaza, LANZA error, igual
//     que antes MailApp, así el registro de la API lo marca como error.
//
// NO VA EN LA TABLA `ACCIONES`: son funciones de apoyo, no acciones.
// ============================================================

function enviarPorServicioMail(destino, asunto, cuerpo) {
  return llamarServicioMail({ destino: destino, asunto: asunto, cuerpo: cuerpo });
}

function llamarServicioMail(payload) {
  var props   = PropertiesService.getScriptProperties();
  var url     = props.getProperty('MAIL_URL');
  var secreto = props.getProperty('MAIL_SECRETO');
  if (!url || !secreto) {
    throw new Error('ServicioMail: faltan MAIL_URL o MAIL_SECRETO en Propiedades del script');
  }

  payload.secreto = secreto;

  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    followRedirects: true
  });

  var texto = resp.getContentText();
  var r;
  try {
    r = JSON.parse(texto);
  } catch (e) {
    throw new Error('ServicioMail: respuesta no válida (HTTP ' + resp.getResponseCode() + '): ' + texto.slice(0, 200));
  }
  if (!r.ok) throw new Error('ServicioMail: ' + r.error);
  return r;
}

/* Ejecutar a mano desde el editor para probar. */
function probarServicioMail() {
  var r = enviarPorServicioMail(
    'ivan.bianchi@explora.com.ar',
    '[PRUEBA] Servicio de mails desde Portal Explora API',
    'Si te llegó este mail, la API ya manda a través de plataforma@explora.com.ar.'
  );
  Logger.log(JSON.stringify(r));
}

function healthServicioMail() {
  Logger.log(JSON.stringify(llamarServicioMail({ accion: 'health' })));
}
