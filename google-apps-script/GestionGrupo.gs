/**
 * ============================================================================
 * MÓDULO COMPLETO DE GESTIÓN, AUDITORÍA Y RENOVACIÓN DE CICLO - GRUPO DE SOCIOS
 * Peña Primitiva Tordueles (Green API)
 * ============================================================================
 */

function formatearChatIdWhatsApp(telefono) {
  if (!telefono) return null;
  var limpio = String(telefono).replace(/\D/g, '');
  if (limpio.length === 11 && limpio.indexOf('34') === 0) {
    limpio = limpio.substring(2);
  }
  if (limpio.length === 9 && (limpio.indexOf('6') === 0 || limpio.indexOf('7') === 0)) {
    return '34' + limpio + '@c.us';
  }
  if (limpio.length >= 9) {
    var sub = limpio.substring(limpio.length - 9);
    return '34' + sub + '@c.us';
  }
  return null;
}

function obtenerCredencialesGrupoSocios() {
  var props = PropertiesService.getScriptProperties();
  return {
    idInstance: props.getProperty('GREEN_API_ID_INSTANCE') || '710722795241',
    apiTokenInstance: props.getProperty('GREEN_API_TOKEN_INSTANCE') || 'a1c3c85f04d34a21ae86403c9ebdbdb54854f9d5f94842a1b3',
    groupId: props.getProperty('GREEN_API_GROUP_SOCIOS_ID') || props.getProperty('GREEN_API_GROUP_ID') || '120363430888892480@g.us'
  };
}

function obtenerParticipantesGrupoReal() {
  var creds = obtenerCredencialesGrupoSocios();
  var url = 'https://api.green-api.com/waInstance' + creds.idInstance + '/getGroupData/' + creds.apiTokenInstance;
  var payload = { groupId: creds.groupId };
  
  var options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
  
  try {
    var response = UrlFetchApp.fetch(url, options);
    var code = response.getResponseCode();
    if (code >= 200 && code < 300) {
      var json = JSON.parse(response.getContentText());
      var map = {};
      var list = json.participants || [];
      list.forEach(function(p) {
        var id = p.id || p.chatId || '';
        if (id) map[id.trim().toLowerCase()] = true;
      });
      return { success: true, participantsMap: map, list: list };
    }
    return { success: false, message: 'Error Green API: ' + response.getContentText() };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

function asegurarColumnasRenovacion(hojaUsuarios) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = null;
  
  if (hojaUsuarios && typeof hojaUsuarios.getLastColumn === 'function') {
    sheet = hojaUsuarios;
  } else if (ss) {
    sheet = ss.getSheetByName('Usuarios') || ss.getActiveSheet();
  }
  
  if (!sheet || typeof sheet.getLastColumn !== 'function') {
    Logger.log('No se pudo determinar la hoja Usuarios');
    return { colRenovacion: -1, colControl: -1 };
  }
  
  var lastCol = sheet.getLastColumn();
  var headers = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  
  var idxRenovacion = -1;
  var idxControl = -1;
  
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c]).trim().toLowerCase();
    if (h === 'renovación ciclo' || h === 'renovacion ciclo') idxRenovacion = c + 1;
    if (h === 'control renovación' || h === 'control renovacion') idxControl = c + 1;
  }
  
  var nextCol = Math.max(1, lastCol + 1);
  if (idxRenovacion === -1) {
    sheet.getRange(1, nextCol).setValue('Renovación Ciclo');
    var lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      sheet.getRange(2, nextCol, lastRow - 1, 1).setValue('No abierta');
    }
    idxRenovacion = nextCol;
    nextCol++;
  }
  
  if (idxControl === -1) {
    sheet.getRange(1, nextCol).setValue('Control Renovación');
    idxControl = nextCol;
  }
  
  return { colRenovacion: idxRenovacion, colControl: idxControl };
}

function procesarAltaSocioWhatsApp(nombreCompleto, telefono) {
  var chatId = formatearChatIdWhatsApp(telefono);
  if (!chatId) return { success: false, message: 'Teléfono inválido: ' + telefono };
  
  var creds = obtenerCredencialesGrupoSocios();
  var grupoReal = obtenerParticipantesGrupoReal();
  var yaEnGrupo = grupoReal.success && grupoReal.participantsMap[chatId.toLowerCase()];
  
  if (!yaEnGrupo) {
    var urlAdd = 'https://api.green-api.com/waInstance' + creds.idInstance + '/addGroupParticipant/' + creds.apiTokenInstance;
    var payloadAdd = { groupId: creds.groupId, participantChatId: chatId };
    var optionsAdd = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payloadAdd),
      muteHttpExceptions: true
    };
    
    var resAdd = UrlFetchApp.fetch(urlAdd, optionsAdd);
    if (resAdd.getResponseCode() < 200 || resAdd.getResponseCode() >= 300) {
      return { success: false, message: 'No se pudo añadir al grupo: ' + resAdd.getContentText() };
    }
    Utilities.sleep(2500);
  }
  
  var cleanPhone = chatId.replace('@c.us', '');
  var mensaje = '🌳🍀 *¡NUEVO SOCIO EN LA PEÑA!* 🍀🌳\n' +
    '━━━━━━━━━━━━━━━━━━━━━━\n' +
    '¡Bienvenido/a al grupo oficial de socios, *' + nombreCompleto + '* (@' + cleanPhone + ')! 👋\n\n' +
    '✅ Tu inscripción y el pago del ciclo han quedado confirmados correctamente. A partir de este momento ya formas parte activa de nuestras jugadas oficiales de *La Primitiva*.\n\n' +
    '📲 *Recuerda que aquí recibirás:*\n' +
    '▪️ La foto del boleto sellado una vez cerrado el plazo oficial de validación de apuestas.\n' +
    '▪️ El escrutinio oficial con nuestros aciertos y el estado del bote.\n\n' +
    '👉 *Consulta tu ficha y nuestra jugada en la WebApp:*\n' +
    'https://torduelespueblo.github.io/Primitiva-Tordueles/\n\n' +
    '¡Mucha suerte, que la próxima lluvia de millones caiga en Tordueles! 🤞🎰';
  
  var urlMsg = 'https://api.green-api.com/waInstance' + creds.idInstance + '/sendMessage/' + creds.apiTokenInstance;
  var payloadMsg = { chatId: creds.groupId, message: mensaje };
  var optionsMsg = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payloadMsg),
    muteHttpExceptions: true
  };
  
  var resMsg = UrlFetchApp.fetch(urlMsg, optionsMsg);
  if (resMsg.getResponseCode() >= 200 && resMsg.getResponseCode() < 300) {
    return { success: true, message: 'Socio añadido y bienvenida enviada.' };
  } else {
    return { success: false, message: 'Socio añadido pero falló el mensaje: ' + resMsg.getContentText() };
  }
}

function procesarBajaSocioWhatsApp(telefono) {
  var chatId = formatearChatIdWhatsApp(telefono);
  if (!chatId) return { success: false, message: 'Teléfono inválido' };
  
  var creds = obtenerCredencialesGrupoSocios();
  var url = 'https://api.green-api.com/waInstance' + creds.idInstance + '/removeGroupParticipant/' + creds.apiTokenInstance;
  var payload = { groupId: creds.groupId, participantChatId: chatId };
  var options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
  
  try {
    var res = UrlFetchApp.fetch(url, options);
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      return { success: true, message: 'Participante retirado del grupo.' };
    } else {
      return { success: false, message: 'Error al retirar de WhatsApp: ' + res.getContentText() };
    }
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

function notificarRenovacionPagadaWhatsApp(nombreCompleto, telefono, cicloSiguiente, nJornadas) {
  var chatId = formatearChatIdWhatsApp(telefono);
  if (!chatId) return { success: false, message: 'Teléfono inválido' };
  
  var creds = obtenerCredencialesGrupoSocios();
  var cleanPhone = chatId.replace('@c.us', '');
  
  var mensaje = '🔄✅ *¡RENOVACIÓN CONFIRMADA!* 🔄✅\n' +
    '━━━━━━━━━━━━━━━━━━━━━━\n' +
    '*' + nombreCompleto + '* (@' + cleanPhone + ') ha confirmado el pago de su cuota para el *Ciclo ' + cicloSiguiente + '* de la *Peña Primitiva Tordueles*.\n\n' +
    '🎟️ Tu plaza titular queda asegurada para seguir jugando en el siguiente bloque de ' + nJornadas + ' jornadas. ¡Mucha suerte! 🍀🤞';
  
  var urlMsg = 'https://api.green-api.com/waInstance' + creds.idInstance + '/sendMessage/' + creds.apiTokenInstance;
  var payloadMsg = { chatId: creds.groupId, message: mensaje };
  var optionsMsg = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payloadMsg),
    muteHttpExceptions: true
  };
  
  try {
    var res = UrlFetchApp.fetch(urlMsg, optionsMsg);
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      return { success: true, message: 'Aviso de renovación enviado a WhatsApp.' };
    }
    return { success: false, message: res.getContentText() };
  } catch (e) {
    return { success: false, message: e.toString() };
  }
}

function auditarGrupoWhatsApp() {
  var grupoReal = obtenerParticipantesGrupoReal();
  if (!grupoReal.success) return { success: false, message: grupoReal.message };
  var participantsMap = grupoReal.participantsMap;
  
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Usuarios');
  if (!sheet) return { success: false, message: 'No se encuentra la pestaña Usuarios' };
  
  var data = sheet.getDataRange().getValues();
  if (data.length <= 1) return { success: true, enGrupoPeroNoTitulares: [], titularesFueraDeGrupo: [] };
  
  var headers = data[0];
  var idxNombre = 1;
  var idxTelefono = 4;
  var idxEstado = 10;
  var idxPago = 6;
  
  for (var h = 0; h < headers.length; h++) {
    var t = String(headers[h]).toLowerCase();
    if (t.indexOf('nombre') !== -1) idxNombre = h;
    if (t.indexOf('tel') !== -1) idxTelefono = h;
    if (t.indexOf('estado') !== -1 && t.indexOf('pago') === -1) idxEstado = h;
    if (t.indexOf('pago') !== -1 || t.indexOf('cuota') !== -1) idxPago = h;
  }
  
  var titularesFueraDeGrupo = [];
  var enGrupoPeroNoTitulares = [];
  var titularesValidosMap = {};
  
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var nombre = String(row[idxNombre] || 'Sin nombre');
    var telefono = String(row[idxTelefono] || '');
    var estado = String(row[idxEstado] || '').trim().toUpperCase();
    var pago = String(row[idxPago] || '').trim().toLowerCase();
    
    var chatId = formatearChatIdWhatsApp(telefono);
    if (!chatId) continue;
    
    var esTitularPagado = (estado === 'TITULAR' && (pago === 'pagado' || pago.indexOf('notificado') !== -1 || pago === 'true'));
    
    if (esTitularPagado) {
      titularesValidosMap[chatId] = { nombre: nombre, telefono: telefono };
      if (!participantsMap[chatId.toLowerCase()]) {
        titularesFueraDeGrupo.push({ nombre: nombre, telefono: telefono, chatId: chatId });
      }
    } else {
      if (participantsMap[chatId.toLowerCase()]) {
        enGrupoPeroNoTitulares.push({ nombre: nombre, telefono: telefono, estado: estado || 'NO TITULAR', chatId: chatId });
      }
    }
  }
  
  return {
    success: true,
    titularesFueraDeGrupo: titularesFueraDeGrupo,
    enGrupoPeroNoTitulares: enGrupoPeroNoTitulares,
    totalGrupoWhatsApp: Object.keys(participantsMap).length
  };
}

function onEdit(e) {
  if (!e) return;
  var range = e.range;
  var sheet = range.getSheet();
  if (sheet.getName() !== 'Usuarios') return;
  
  var row = range.getRow();
  var col = range.getColumn();
  if (row <= 1) return;
  
  var sheetData = sheet.getDataRange().getValues();
  var headers = sheetData[0];
  
  var cols = asegurarColumnasRenovacion(sheet);
  var colRenovacion = cols.colRenovacion;
  var colControl = cols.colControl;
  
  var idxNombre = 1;
  var idxTelefono = 4;
  var idxEstado = 10;
  var idxPago = 6;
  
  for (var h = 0; h < headers.length; h++) {
    var t = String(headers[h]).toLowerCase();
    if (t.indexOf('nombre') !== -1) idxNombre = h;
    if (t.indexOf('tel') !== -1) idxTelefono = h;
    if (t.indexOf('estado') !== -1 && t.indexOf('pago') === -1) idxEstado = h;
    if (t.indexOf('pago') !== -1 || t.indexOf('cuota') !== -1) idxPago = h;
  }
  
  var rowVals = sheetData[row - 1];
  var nombre = String(rowVals[idxNombre] || 'Socio');
  var telefono = String(rowVals[idxTelefono] || '');
  var estado = String(rowVals[idxEstado] || '').trim().toUpperCase();
  var pago = String(rowVals[idxPago] || '').trim().toLowerCase();
  
  var esTitularPagado = (estado === 'TITULAR' && (pago === 'pagado' || pago.indexOf('notificado') !== -1 || pago === 'true'));
  if (esTitularPagado) {
    procesarAltaSocioWhatsApp(nombre, telefono);
  } else if (estado === 'BAJA') {
    procesarBajaSocioWhatsApp(telefono);
  }
  
  if (col === colRenovacion) {
    var valRenov = String(rowVals[colRenovacion - 1] || '').trim().toLowerCase();
    if (valRenov === 'pagado') {
      var ctrlVal = String(rowVals[colControl - 1] || '');
      var cicloSiguiente = 2;
      var marcaControl = 'RENOV_CICLO_' + cicloSiguiente + '_OK';
      
      if (ctrlVal.indexOf(marcaControl) === -1) {
        notificarRenovacionPagadaWhatsApp(nombre, telefono, cicloSiguiente, 10);
        sheet.getRange(row, colControl).setValue(marcaControl);
      }
    }
  }
}
