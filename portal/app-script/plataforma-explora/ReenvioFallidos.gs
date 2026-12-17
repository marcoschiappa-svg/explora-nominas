// ============================================================
// ReenvioFallidos.gs — Portal Explora API — USO ÚNICO
// ============================================================
//
// v1 — 02/12/2026
//
// SÍNTOMA
//   Entre el 01/12 17:20 y el 02/12 12:14 fallaron 22 envíos distintos por
//   cuota diaria de email agotada en explora.portal.ops@gmail.com.
//
// QUÉ HACE
//   Reenvía, a través del Servicio de Mails (plataforma@), un aviso por cada
//   combinación OV + evento fallida (los repetidos de OV-2892 y OV-2949 van una
//   sola vez, con la hora del último intento), más los 4 "viaje finalizado".
//   Mismo asunto que el original con " (reenvío)" al final, mismos
//   destinatarios que figuran en el log.
//
// LIMITACIONES CONOCIDAS
//   1. El cuerpo original no se puede reconstruir (el log no guarda el
//      payload): el mail dice qué pasó y remite al portal.
//   2. En las nominaciones fallidas no se reenvía el segundo mail al
//      transportista: el script cortó antes de armarlo y el log no tiene esos
//      destinatarios.
//
// USO
//   Ejecutar reenviarFallidos() UNA vez desde el editor. No hace falta
//   publicar una nueva versión. Si se vuelve a ejecutar, se niega (marca en
//   Propiedades del script). Después de verificar, borrar este archivo.
// ============================================================

var REENVIO_MARCA = 'REENVIO_FALLIDOS_0112_HECHO';

var REENVIO_COORD    = ['julian.deparis@explora.com.ar', 'luis.hernandez@explora.com.ar', 'ezequiel.marangoni@explora.com.ar'];
var REENVIO_COORD_LOG = REENVIO_COORD.concat(['logistica@explora.com.ar']);

var REENVIO_LISTA = [
  // ---- Unidad nominada (coordinadores + logística) ----
  ['01/12/2026 17:22', 'nominar_unidad', '[OV-2892] - Unidad nominada - Biodiesel - 31 tn - PAN AMERICAN ENERGY', REENVIO_COORD_LOG],
  ['01/12/2026 17:28', 'nominar_unidad', '[OV-2970] - Unidad nominada - EMAG - 30 tn - PEYTE',                     REENVIO_COORD_LOG],
  ['01/12/2026 17:30', 'nominar_unidad', '[OV-2995] - Unidad nominada - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD_LOG],
  ['01/12/2026 17:31', 'nominar_unidad', '[OV-2985] - Unidad nominada - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD_LOG],
  ['01/12/2026 17:42', 'nominar_unidad', '[OV-2949] - Unidad nominada - Biodiesel - 31 tn - PAN AMERICAN ENERGY', REENVIO_COORD_LOG],
  ['01/12/2026 17:48', 'nominar_unidad', '[OV-3006] - Unidad nominada - Biodiesel - 31 tn - PAN AMERICAN ENERGY', REENVIO_COORD_LOG],
  ['02/12/2026 11:20', 'nominar_unidad', '[OV-2996] - Unidad nominada - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD_LOG],
  ['02/12/2026 11:21', 'nominar_unidad', '[OV-2948] - Unidad nominada - EMAG - 30 tn - RIZOBACTER',                REENVIO_COORD_LOG],
  ['02/12/2026 11:21', 'nominar_unidad', '[OV-3001] - Unidad nominada - EMAG - 30 tn - PEYTE',                     REENVIO_COORD_LOG],

  // ---- Despacho aceptado (coordinadores) ----
  ['01/12/2026 17:27', 'confirmar_despacho', '[OV-2970] - Despacho aceptado - EMAG - 30 tn - PEYTE',                     REENVIO_COORD],
  ['01/12/2026 17:29', 'confirmar_despacho', '[OV-2995] - Despacho aceptado - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD],
  ['01/12/2026 17:30', 'confirmar_despacho', '[OV-2985] - Despacho aceptado - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD],
  ['01/12/2026 17:40', 'confirmar_despacho', '[OV-2949] - Despacho aceptado - Biodiesel - 31 tn - PAN AMERICAN ENERGY', REENVIO_COORD],
  ['01/12/2026 17:47', 'confirmar_despacho', '[OV-3006] - Despacho aceptado - Biodiesel - 31 tn - PAN AMERICAN ENERGY', REENVIO_COORD],
  ['02/12/2026 11:20', 'confirmar_despacho', '[OV-2996] - Despacho aceptado - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD],
  ['02/12/2026 11:20', 'confirmar_despacho', '[OV-2948] - Despacho aceptado - EMAG - 30 tn - RIZOBACTER',                REENVIO_COORD],
  ['02/12/2026 12:14', 'confirmar_despacho', '[OV-2986] - Despacho aceptado - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD],
  ['02/12/2026 12:14', 'confirmar_despacho', '[OV-2988] - Despacho aceptado - EMAG - 30 tn - PRO CROP',                  REENVIO_COORD],

  // ---- Viaje finalizado por el chofer (coordinadores) — viaje en la columna 5 ----
  ['01/12/2026 20:33', 'chofer_finalizo', '[—] - Viaje finalizado por el chofer - EMAG - 30 tn - PRO CROP',  REENVIO_COORD, '9FrNNvSuhsXKpWWYh85E'],
  ['01/12/2026 20:34', 'chofer_finalizo', '[—] - Viaje finalizado por el chofer - EMAG - 30 tn - PRO CROP',  REENVIO_COORD, '25MJfUmKye8nW5Rl5Au9'],
  ['01/12/2026 20:34', 'chofer_finalizo', '[—] - Viaje finalizado por el chofer - EMAG - 30 tn - SERV QUIM', REENVIO_COORD, 'tTcvgQRPMX9Vp5CNh1ns'],
  ['01/12/2026 20:34', 'chofer_finalizo', '[—] - Viaje finalizado por el chofer - EMAG - 30 tn - PRO CROP',  REENVIO_COORD, 'uMAPwp6omZjtyuoVkUmR']
];

function reenviarFallidos() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(REENVIO_MARCA)) {
    Logger.log('Ya se ejecutó el ' + props.getProperty(REENVIO_MARCA) + '. No se reenvía de nuevo.');
    return;
  }

  var ok = 0, fallas = 0;
  for (var i = 0; i < REENVIO_LISTA.length; i++) {
    var r = REENVIO_LISTA[i];
    var fechaOriginal = r[0], evento = r[1], asunto = r[2], destinos = r[3], viaje = r[4];

    var cuerpo =
      'REENVÍO DE AVISO\n\n' +
      'Este aviso debió llegarte el ' + fechaOriginal + ' y no salió por una falla\n' +
      'del sistema de mails del portal (cuota diaria agotada), ya resuelta.\n\n' +
      'Evento:    ' + evento + '\n' +
      (viaje ? 'Viaje:     ' + viaje + '\n' : '') +
      '\nEl detalle completo está en el portal:\n' + URL_PORTAL;

    try {
      var res = enviarPorServicioMail(destinos.join(','), asunto + ' (reenvío)', cuerpo + PIE_CORREO);
      Logger.log('OK  [' + res.estado + '] ' + asunto);
      ok++;
    } catch (e) {
      Logger.log('ERR ' + asunto + ' → ' + e.message);
      fallas++;
    }
  }

  Logger.log('Terminado: ' + ok + ' ok, ' + fallas + ' con error, de ' + REENVIO_LISTA.length + '.');
  if (fallas === 0) props.setProperty(REENVIO_MARCA, new Date().toISOString());
}
