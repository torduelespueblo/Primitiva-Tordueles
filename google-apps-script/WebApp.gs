/**
 * ============================================================================
 * PEÑA PRIMITIVA TORDUELES - WEBAPP FRONTEND CONTROLLER (HtmlService)
 * Archivo: WebApp.gs
 * ============================================================================
 *
 * Controlador principal de la WebApp SPA (Mobile-First PWA):
 * - doGet(e): sirve Index.html compilado con <?!= include('Estilos'); ?> y <?!= include('Logica'); ?>
 * - include(filename): inserta Estilos.html y Logica.html
 * - Módulos backend:
 *   1. Pantalla Dual: validarLoginDNI(dni) & registrarNuevoJugadorDesdeWeb(datos)
 *   2. Reglamento: aceptarReglamento(dni)
 *   3. Vista Pública RGPD: obtenerListaJugadoresPublica()
 *   4. Panel Admin Protegido: obtenerListaJugadoresAdmin(password),
 *      actualizarEstadoPagoAdmin(fila, nuevoEstado, password),
 *      aprobarSaltoDeNivelAdmin(password)
 *   5. Automatización Banner Naranja: obtenerJornadaActual()
 *   6. Dashboard Consolidado: obtenerDatosDashboard(dni)
 */

var WEBAPP_ADMIN_CONFIG = {
  // Se recomienda configurar 'ADMIN_PASSWORD' en Propiedades del Script de Apps Script
  DEFAULT_ADMIN_PASSWORD: '230696',
  DEFAULT_SPREADSHEET_ID: '18R_F67pOt4pYBD5VqzBln12H-VMxUx-qmoeCewwz8qw',
  JORNADAS_POR_CICLO: 10
};

// ============================================================================
// 1. CONTROLADOR DE VISTAS Y ENDPOINT WEB (HtmlService & API REST)
// ============================================================================

function doGet(e) {
  if (e && e.parameter && (e.parameter.api === 'true' || e.parameter.action === 'status' || e.parameter.format === 'json')) {
    try {
      var accion = e.parameter.action || 'status';
      var payload = {};

      if (accion === 'listaPublica') {
        payload = obtenerListaJugadoresPublica();
      } else if (accion === 'jornadaActual') {
        payload = obtenerJornadaActual();
      } else if (accion === 'boletinDiario') {
        payload = obtenerBoletinDiarioLive(new Date(), null, null);
      } else if (accion === 'enviarBoletin') {
        payload = enviarBoletinDiarioWhatsApp(true);
      } else if (accion === 'escrutinioConsenso') {
        payload = ejecutarMotorPuenteRSSConsenso();
      } else if (accion === 'escrutinioCiclo') {
        payload = obtenerEscrutinioDelCiclo();
      } else if (accion === 'imagenResguardo') {
        var fileIdParam = String(e.parameter.id || '').trim();
        if (!fileIdParam || !/^[a-zA-Z0-9_-]{10,}$/.test(fileIdParam)) {
          payload = { success: false, message: 'ID de resguardo no válido.' };
        } else {
          var driveFile = DriveApp.getFileById(fileIdParam);
          var blob = driveFile.getBlob();
          var mime = blob.getContentType() || 'image/jpeg';
          var b64 = Utilities.base64Encode(blob.getBytes());
          payload = {
            success: true,
            id: fileIdParam,
            mimeType: mime,
            dataUrl: 'data:' + mime + ';base64,' + b64
          };
        }
      } else {
        var ss = obtenerSpreadsheetPeña();
        var sheetTesoreria = ss.getSheetByName('Tesorería');
        var sheetConfig = typeof asegurarColumnasConfiguracion === 'function'
          ? asegurarColumnasConfiguracion(ss)
          : ss.getSheetByName('Configuracion');
        var jornadaInfo = obtenerJornadaActual();
        var bolsa = 0;
        var gananciaSemanal = 0;

        if (sheetTesoreria && sheetTesoreria.getLastRow() >= 2) {
          var rawBolsa = parseFloat(sheetTesoreria.getRange(2, 4).getValue());
          bolsa = isNaN(rawBolsa) ? 0 : rawBolsa;
          if (sheetTesoreria.getLastColumn() >= 5) {
            var rawSemanal = parseFloat(sheetTesoreria.getRange(2, 5).getValue());
            gananciaSemanal = isNaN(rawSemanal) ? 0 : rawSemanal;
          }
        }

        var conteo = obtenerConteoJugadoresPublico(ss);
        var boletoResumen = obtenerResumenBoletoSinCombinacion(ss);
        var modoCaptacionInicial = obtenerModoCaptacionInicial(ss);
        var identificador = String(e.parameter.identificador || '').trim();
        var acceso = { autorizado: false, rol: 'VISITOR' };
        var listaPublica = [];
        var boletoActivo = null;
        var boletosActivos = [];
        var ultimosJugados = [];

        if (identificador) {
          var validacion = validarAccesoSocioWeb(identificador);
          if (validacion && validacion.success) {
            acceso = {
              autorizado: true,
              rol: validacion.rol,
              user: validacion.user
            };
            listaPublica = validacion.listaPublica || [];
            boletoActivo = validacion.rol === 'TITULAR' ? validacion.boletoActivo : null;
            boletosActivos = validacion.rol === 'TITULAR' ? (validacion.boletosActivos || []) : [];
            ultimosJugados = validacion.rol === 'TITULAR' ? (validacion.ultimosJugados || []) : [];
          }
        }

        payload = {
          status: 'OK',
          app: 'Peña Primitiva Tordueles',
          ciclo: jornadaInfo.cicloActual,
          jornada: jornadaInfo.jornadaActual,
          jornadaEnCiclo: jornadaInfo.jornadaEnCiclo,
          esPeriodoRenovacion: jornadaInfo.esPeriodoRenovacion,
          bolsaPremios: bolsa,
          gananciaSemanal: gananciaSemanal,
          boletinDiarioActivo: sheetConfig ? (String(sheetConfig.getRange('A2').getValue()).trim().toUpperCase() === 'SÍ') : true,
          notificarTodos: sheetConfig ? (String(sheetConfig.getRange('B2').getValue()).trim().toUpperCase() === 'SÍ') : true,
          modoCaptacionInicial: modoCaptacionInicial,
          conteoTitulares: conteo.titulares,
          conteoSuplentes: conteo.suplentes,
          boletoResumen: boletoResumen,
          acceso: acceso,
          boletoActivo: boletoActivo,
          boletosActivos: boletosActivos,
          ultimosJugados: ultimosJugados,
          listaPublica: listaPublica,
          timestamp: new Date().toISOString()
        };
      }

      return ContentService.createTextOutput(JSON.stringify(payload))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'ERROR',
        success: false,
        message: err.message
      })).setMimeType(ContentService.MimeType.JSON);
    }
  }

  var template = HtmlService.createTemplateFromFile('Index');
  return template.evaluate()
    .setTitle('Peña Primitiva Tordueles | Portal Oficial')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no')
    .addMetaTag('theme-color', '#0A2540')
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-status-bar-style', 'black-translucent')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    var contents = (e && e.postData && e.postData.contents) ? JSON.parse(e.postData.contents) : {};
    var action = contents.action;

    if (action === 'registro') {
      var res = registrarNuevoJugadorDesdeWeb(contents.datos);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'validarAccesoSocio') {
      var resAcceso = validarAccesoSocioWeb(contents.identificador || contents.dni || contents.telefono);
      return ContentService.createTextOutput(JSON.stringify(resAcceso))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'validarAdmin') {
      var valido = validarPasswordAdmin(contents.password);
      return ContentService.createTextOutput(JSON.stringify({ success: valido }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'programarBoleto') {
      var resBoleto = guardarOProgramarBoletoDesdeWeb(contents.datos);
      return ContentService.createTextOutput(JSON.stringify(resBoleto))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'programarJornadaMultiple') {
      var resJornadaMulti = guardarOProgramarJornadaMultipleDesdeWeb(contents.datos);
      return ContentService.createTextOutput(JSON.stringify(resJornadaMulti))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'adminJugadores') {
      var resAdmin = obtenerListaJugadoresAdmin(contents.password);
      return ContentService.createTextOutput(JSON.stringify(resAdmin))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarPagoAdmin') {
      var resPago = actualizarEstadoPagoAdmin(contents.fila, contents.nuevoEstado, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resPago))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarEstadoUsuarioAdmin') {
      var resEstado = actualizarEstadoUsuarioAdmin(contents.fila, contents.nuevoEstado, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resEstado))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'aprobarSaltoNivel') {
      var resSalto = aprobarSaltoDeNivelAdmin(contents.password);
      return ContentService.createTextOutput(JSON.stringify(resSalto))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'guardarPremioManual') {
      if (!validarPasswordAdmin(contents.password)) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: 'Acceso no autorizado.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var resPremio = guardarPremioManual(contents.cantidad, contents.datos);
      return ContentService.createTextOutput(JSON.stringify(resPremio))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarBotePremios') {
      if (!validarPasswordAdmin(contents.password)) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: 'Acceso no autorizado.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var resBote = actualizarBotePremios(
        contents.cantidad !== undefined ? contents.cantidad : contents.importe,
        contents.password,
        contents.gananciaSemanal
      );
      return ContentService.createTextOutput(JSON.stringify(resBote))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'sumarGananciaSemanal') {
      if (!validarPasswordAdmin(contents.password)) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: 'Acceso no autorizado.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var resSemanal = sumarGananciaSemanal(
        contents.cantidad !== undefined ? contents.cantidad : contents.importe,
        contents.modo,
        contents.password
      );
      return ContentService.createTextOutput(JSON.stringify(resSemanal))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'registrarTokenFCM') {
      var resToken = registrarTokenFCMUsuario(contents);
      return ContentService.createTextOutput(JSON.stringify(resToken))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'registrarInstalacionPWA') {
      var resInst = registrarInstalacionPWADesdeWeb(contents);
      return ContentService.createTextOutput(JSON.stringify(resInst))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'adminInstalaciones') {
      var resAdminInst = obtenerInstalacionesAdmin(contents.password);
      return ContentService.createTextOutput(JSON.stringify(resAdminInst))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarModoCaptacion') {
      var resModo = actualizarModoCaptacionAdmin(contents.activo, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resModo))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarModoResumen') {
      var resResumen = actualizarModoResumenAdmin(contents.activo, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resResumen))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'actualizarNotificarTodos') {
      var resNotifAll = actualizarNotificarTodosAdmin(contents.activo, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resNotifAll))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'eliminarBoletoActivo') {
      var resDel = eliminarBoletoActivoDesdeWeb(contents.id, contents.password);
      return ContentService.createTextOutput(JSON.stringify(resDel))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'notificarPagoSocio') {
      var resNotifPago = notificarPagoSocio(
        contents.identificador || contents.dni || contents.telefono || contents.fila,
        contents.metodo
      );
      return ContentService.createTextOutput(JSON.stringify(resNotifPago))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'validarPagoAdmin') {
      if (!validarPasswordAdmin(contents.password)) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: 'Acceso no autorizado.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var resValidarPago = validarPagoAdmin(
        contents.dni || contents.identificador || contents.fila,
        contents.nuevoEstado,
        contents.password
      );
      return ContentService.createTextOutput(JSON.stringify(resValidarPago))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'OK', received: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: 'ERROR',
      success: false,
      message: err.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Inserta archivos HTML modulares (Estilos.html, Logica.html) dentro de Index.html
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ============================================================================
// 2. MÓDULO 1: PANTALLA DUAL (LOGIN DNI / REGISTRO INTELIGENTE)
// ============================================================================

/**
 * Verifica si un DNI o NIE existe en la pestaña 'Usuarios'.
 * Si existe: devuelve la ficha del socio para abrir el Dashboard.
 * Si NO existe: devuelve { success: false, notFound: true } para activar el registro.
 */
function validarLoginDNI(dniInput) {
  try {
    if (!dniInput || typeof dniInput !== 'string') {
      return { success: false, notFound: false, message: 'Por favor, introduce un DNI o NIE válido.' };
    }

    var dniLimpio = dniInput.trim().toUpperCase().replace(/[\s-]/g, '');
    if (dniLimpio.length < 5) {
      return { success: false, notFound: false, message: 'Formato de DNI/NIE demasiado corto.' };
    }

    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return {
        success: false,
        notFound: true,
        dniBuscado: dniLimpio,
        message: 'DNI no encontrado en el censo. Accediendo al registro inicial.'
      };
    }

    var lastRow = sheetUsuarios.getLastRow();
    var numColsU = Math.max(12, sheetUsuarios.getLastColumn());
    // Columnas A..L: 1:Timestamp, 2:Nombre, 3:Apellidos, 4:DNI, 5:Teléfono, 6:IBAN, 7:Pago, 8:Ciclo, 9:Reglamento, 10:%Part, 11:Estado, 12:Fecha Aviso Pago
    var datos = sheetUsuarios.getRange(2, 1, lastRow - 1, numColsU).getValues();

    for (var i = 0; i < datos.length; i++) {
      var fila = datos[i];
      var dniFila = (fila[3] || '').toString().trim().toUpperCase().replace(/[\s-]/g, '');

      if (dniFila && dniFila === dniLimpio) {
        var nombre = (fila[1] || '').toString().trim();
        var apellidos = (fila[2] || '').toString().trim();
        var estadoPago = (fila[6] || 'Pendiente').toString().trim();
        var fechaAvisoPago = (fila[11] || '').toString().trim();
        var cicloActual = parseInt(fila[7], 10) || 1;
        var reglamentoAceptado = fila[8] === true || fila[8] === 'TRUE' || fila[8] === 1 || fila[8] === 'SÍ';
        var porcentajePart = fila[9] || 0;
        var estado = (fila[10] || 'Titular').toString().trim();

        if (estado.toUpperCase() === 'BAJA') {
          return {
            success: false,
            notFound: false,
            baja: true,
            message: 'Tu ficha figura como BAJA definitiva conforme al Artículo 4 del Reglamento.'
          };
        }

        return {
          success: true,
          notFound: false,
          user: {
            filaIndex: i + 2,
            dni: dniLimpio,
            nombre: nombre,
            apellidos: apellidos,
            nombreCompleto: (nombre + ' ' + apellidos).trim(),
            estadoPago: estadoPago,
            pago: estadoPago,
            fechaAvisoPago: fechaAvisoPago,
            cicloActual: cicloActual,
            reglamentoAceptado: reglamentoAceptado,
            porcentajeParticipacion: typeof porcentajePart === 'number' ? (porcentajePart * 100).toFixed(2) + '%' : String(porcentajePart),
            estado: estado
          }
        };
      }
    }

    return {
      success: false,
      notFound: true,
      dniBuscado: dniLimpio,
      message: 'DNI no encontrado en el registro oficial.'
    };
  } catch (err) {
    return { success: false, notFound: false, message: 'Error interno al validar: ' + err.message };
  }
}

/**
 * Alta inicial desde el Formulario Inteligente (sin DNI ni IBAN por privacidad inicial).
 * Registra Nombre, Apellidos, Teléfono Móvil, sello temporal con milisegundos y estado 'Suplente'.
 */
function registrarNuevoJugadorDesdeWeb(datos) {
  try {
    if (!datos || !datos.nombre || !datos.apellidos || !datos.telefono) {
      return { success: false, message: 'Nombre, Apellidos y Teléfono Móvil son obligatorios.' };
    }
    if (!datos.reglamentoAceptado) {
      return { success: false, message: 'Es obligatorio aceptar el Reglamento Oficial para continuar.' };
    }

    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios) {
      return { success: false, message: 'La hoja "Usuarios" no está inicializada.' };
    }

    var ahora = new Date();
    var zonaHoraria = Session.getScriptTimeZone() || 'GMT+1';
    var timestampMs = Utilities.formatDate(ahora, zonaHoraria, 'dd/MM/yyyy HH:mm:ss.SSS');

    var nombreLimpio = String(datos.nombre).trim();
    var apellidosLimpio = String(datos.apellidos).trim();
    var telefonoLimpio = String(datos.telefono).trim();

    var lastRow = sheetUsuarios.getLastRow();
    var suplentesActuales = 0;
    var nuevaFila = lastRow + 1;
    if (lastRow >= 2) {
      var valores = sheetUsuarios.getRange(2, 1, lastRow - 1, 11).getValues();
      var filaLibreEncontrada = false;
      for (var i = 0; i < valores.length; i++) {
        var nomFila = String(valores[i][1] || '').trim();
        var tsFila = String(valores[i][0] || '').trim();
        if (!filaLibreEncontrada && !nomFila && !tsFila) {
          nuevaFila = i + 2;
          filaLibreEncontrada = true;
        }
        if (nomFila && String(valores[i][10] || '').trim() === 'Suplente') {
          suplentesActuales++;
        }
      }
    }

    var posicionEspera = suplentesActuales + 1;
    var jornadaInfo = obtenerJornadaActual();

    sheetUsuarios.getRange(nuevaFila, 1).setNumberFormat('@').setValue(timestampMs);
    sheetUsuarios.getRange(nuevaFila, 2).setValue(nombreLimpio);
    sheetUsuarios.getRange(nuevaFila, 3).setValue(apellidosLimpio);
    sheetUsuarios.getRange(nuevaFila, 4).setNumberFormat('@').setValue(''); // Sin DNI en fase inicial
    sheetUsuarios.getRange(nuevaFila, 5).setNumberFormat('@').setValue(telefonoLimpio);
    sheetUsuarios.getRange(nuevaFila, 6).setNumberFormat('@').setValue(''); // Sin IBAN en fase inicial
    sheetUsuarios.getRange(nuevaFila, 7).setValue('Pendiente');
    sheetUsuarios.getRange(nuevaFila, 8).setValue(jornadaInfo.cicloActual || 1);
    sheetUsuarios.getRange(nuevaFila, 9).setValue(true);
    sheetUsuarios.getRange(nuevaFila, 10).setFormula('=IF(K' + nuevaFila + '="Titular", IFERROR(1 / COUNTIF($K$2:$K, "Titular"), 0), 0)');
    var celdaEstado = sheetUsuarios.getRange(nuevaFila, 11);
    celdaEstado.clearDataValidations();
    celdaEstado.setValue('Suplente');

    var conteoActualizado = obtenerConteoJugadoresPublico(ss);
    var listaPublicaActualizada = obtenerListaJugadoresPublica();

    return {
      success: true,
      timestamp: timestampMs,
      nombre: (nombreLimpio + ' ' + apellidosLimpio).trim(),
      estado: 'Suplente',
      posicionEspera: posicionEspera,
      conteoTitulares: conteoActualizado.titulares,
      conteoSuplentes: conteoActualizado.suplentes,
      listaPublica: listaPublicaActualizada,
      user: {
        filaIndex: nuevaFila,
        dni: '',
        nombre: nombreLimpio,
        apellidos: apellidosLimpio,
        nombreCompleto: (nombreLimpio + ' ' + apellidosLimpio).trim(),
        estadoPago: 'Pendiente',
        pago: 'Pendiente',
        cicloActual: jornadaInfo.cicloActual || 1,
        reglamentoAceptado: true,
        porcentajeParticipacion: '0.00%',
        estado: 'Suplente'
      }
    };
  } catch (err) {
    return { success: false, message: 'Error al formalizar el alta: ' + err.message };
  }
}

/**
 * Registra la aceptación del reglamento oficial para un socio existente (Columna I = TRUE).
 */
function aceptarReglamento(dniInput) {
  try {
    if (!dniInput) {
      return { success: false, message: 'DNI requerido.' };
    }
    var dniLimpio = dniInput.trim().toUpperCase().replace(/[\s-]/g, '');
    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    var lastRow = sheetUsuarios.getLastRow();
    if (lastRow < 2) {
      return { success: false, message: 'Sin registros.' };
    }

    var dnis = sheetUsuarios.getRange(2, 4, lastRow - 1, 1).getValues();
    for (var i = 0; i < dnis.length; i++) {
      var d = (dnis[i][0] || '').toString().trim().toUpperCase().replace(/[\s-]/g, '');
      if (d === dniLimpio) {
        sheetUsuarios.getRange(i + 2, 9).setValue(true);
        return { success: true, message: 'Reglamento aceptado formalmente.' };
      }
    }
    return { success: false, message: 'Usuario no localizado.' };
  } catch (err) {
    return { success: false, message: 'Error al registrar aceptación: ' + err.message };
  }
}

// ============================================================================
// 3. MÓDULO 3: VISTA PÚBLICA DE JUGADORES (SEGURIDAD RGPD EN SERVIDOR)
// ============================================================================

function formatearTimestampUsuario(rawTs) {
  if (!rawTs) return '';
  if (rawTs instanceof Date) {
    return Utilities.formatDate(rawTs, 'Europe/Madrid', 'dd/MM/yyyy HH:mm:ss.SSS');
  }
  return String(rawTs).trim();
}

function convertirTimestampAMs(rawTs) {
  if (!rawTs) return Number.MAX_SAFE_INTEGER;
  if (rawTs instanceof Date) return rawTs.getTime();
  var str = String(rawTs).trim();
  // Formato dd/MM/yyyy HH:mm:ss.SSS
  var m = str.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/);
  if (m) {
    var d = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10) - 1;
    var y = parseInt(m[3], 10);
    var hh = parseInt(m[4], 10);
    var mm = parseInt(m[5], 10);
    var ss = parseInt(m[6], 10);
    var ms = m[7] ? parseInt((m[7] + '000').slice(0, 3), 10) : 0;
    return new Date(y, mo, d, hh, mm, ss, ms).getTime();
  }
  var parsed = Date.parse(str);
  return isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

/**
 * Extrae el censo de 'Usuarios' y ELIMINA en el servidor DNI, Teléfono, IBAN y Estado de Pago.
 * Devuelve únicamente: [{ id, timestamp, timestampMs, nombre, apellidos, estado }]
 */
function obtenerListaJugadoresPublica() {
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return [];
    }

    var lastRow = sheetUsuarios.getLastRow();
    var rows = sheetUsuarios.getRange(2, 1, lastRow - 1, 11).getValues();
    var listaCensurada = [];

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var nombre = (r[1] || '').toString().trim();
      var apellidos = (r[2] || '').toString().trim();
      var estado = (r[10] || 'Suplente').toString().trim();

      if (nombre && estado.toUpperCase() !== 'BAJA' && estado.toUpperCase() !== 'BAJA DEFINITIVA') {
        listaCensurada.push({
          id: listaCensurada.length + 1,
          timestamp: formatearTimestampUsuario(r[0]),
          timestampMs: convertirTimestampAMs(r[0]),
          nombre: nombre,
          apellidos: apellidos,
          estado: estado
        });
      }
    }

    return listaCensurada;
  } catch (err) {
    Logger.log('Error en obtenerListaJugadoresPublica: ' + err.message);
    return [];
  }
}

/**
 * Devuelve únicamente las cifras globales (Titulares y Suplentes), sin nombres ni datos personales.
 */
function obtenerConteoJugadoresPublico(ss) {
  try {
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return { titulares: 0, suplentes: 0 };
    }
    var lastRow = sheetUsuarios.getLastRow();
    var rows = sheetUsuarios.getRange(2, 2, lastRow - 1, 10).getValues();
    var titulares = 0;
    var suplentes = 0;

    for (var i = 0; i < rows.length; i++) {
      var nombre = String(rows[i][0] || '').trim();
      var estado = String(rows[i][9] || 'Suplente').trim().toUpperCase();
      if (!nombre || estado === 'BAJA' || estado === 'BAJA DEFINITIVA') continue;
      if (estado === 'TITULAR') {
        titulares++;
      } else {
        suplentes++;
      }
    }
    return { titulares: titulares, suplentes: suplentes };
  } catch (e) {
    return { titulares: 0, suplentes: 0 };
  }
}

/**
 * Devuelve si el Modo Captación Inicial está activo en la pestaña 'Configuracion' (C2).
 */
function obtenerModoCaptacionInicial(ss) {
  try {
    if (typeof obtenerModoCaptacionInicialConfig === 'function') {
      return obtenerModoCaptacionInicialConfig(ss);
    }
    var sheetConfig = ss.getSheetByName('Configuracion');
    if (!sheetConfig) return false;
    var val = String(sheetConfig.getRange('C2').getValue() || 'NO').trim().toUpperCase();
    return val === 'SÍ' || val === 'SI' || val === 'TRUE' || val === '1';
  } catch (e) {
    return false;
  }
}

function actualizarModoResumenAdmin(activo, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetConfig = typeof asegurarColumnasConfiguracion === 'function'
      ? asegurarColumnasConfiguracion(ss)
      : ss.getSheetByName('Configuracion');
    if (!sheetConfig) {
      sheetConfig = ss.insertSheet('Configuracion');
      sheetConfig.getRange(1, 1, 1, 3).setValues([['ModoResumen', 'NotificarTodos', 'ModoCaptacionInicial']]);
      sheetConfig.getRange('A2').setValue('SÍ');
      sheetConfig.getRange('B2').setValue('NO');
    }
    var flag = Boolean(activo) ? 'SÍ' : 'NO';
    sheetConfig.getRange('A2').setValue(flag);
    SpreadsheetApp.flush();
    return {
      success: true,
      sendDailyGeneralSummary: Boolean(activo),
      valorCelda: flag,
      message: Boolean(activo)
        ? 'Resumen diario general activado en Google Sheets.'
        : 'Resumen diario general desactivado en Google Sheets.'
    };
  } catch (err) {
    return { success: false, message: 'Error actualizando Modo Resumen: ' + err.message };
  }
}

/**
 * Activa o desactiva el Modo Captación Inicial (pestaña 'Configuracion', celda C2) desde el Panel Admin.
 */
function actualizarModoCaptacionAdmin(activo, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetConfig = typeof asegurarColumnasConfiguracion === 'function'
      ? asegurarColumnasConfiguracion(ss)
      : ss.getSheetByName('Configuracion');
    if (!sheetConfig) {
      sheetConfig = ss.insertSheet('Configuracion');
      sheetConfig.getRange(1, 1, 1, 3).setValues([['ModoResumen', 'NotificarTodos', 'ModoCaptacionInicial']]);
      sheetConfig.getRange('A2').setValue('SÍ');
      sheetConfig.getRange('B2').setValue('NO');
    }
    var flag = Boolean(activo) ? 'SÍ' : 'NO';
    sheetConfig.getRange('C2').setValue(flag);
    SpreadsheetApp.flush();
    return {
      success: true,
      modoCaptacionInicial: Boolean(activo),
      valorCelda: flag,
      message: Boolean(activo)
        ? 'Modo Captación Inicial activado: listado y orden de socios ocultos públicamente.'
        : 'Modo Captación Inicial desactivado: listado público y orden de socios visibles.'
    };
  } catch (err) {
    return { success: false, message: 'Error actualizando Modo Captación Inicial: ' + err.message };
  }
}

function actualizarNotificarTodosAdmin(activo, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetConfig = typeof asegurarColumnasConfiguracion === 'function'
      ? asegurarColumnasConfiguracion(ss)
      : ss.getSheetByName('Configuracion');
    if (!sheetConfig) {
      sheetConfig = ss.insertSheet('Configuracion');
      sheetConfig.getRange(1, 1, 1, 3).setValues([['ModoResumen', 'NotificarTodos', 'ModoCaptacionInicial']]);
      sheetConfig.getRange('A2').setValue('SÍ');
      sheetConfig.getRange('B2').setValue('SÍ');
    }
    var flag = Boolean(activo) ? 'SÍ' : 'NO';
    sheetConfig.getRange('B2').setValue(flag);
    SpreadsheetApp.flush();
    return {
      success: true,
      sendDrawDayTicketAt2035: Boolean(activo),
      valorCelda: flag,
      message: Boolean(activo)
        ? 'Notificación de resguardo a las 20:35 activada en Google Sheets.'
        : 'Notificación de resguardo a las 20:35 desactivada en Google Sheets.'
    };
  } catch (err) {
    return { success: false, message: 'Error actualizando NotificarTodos: ' + err.message };
  }
}

/**
 * Indica si existe uno o más boletos sellados/programados para la jornada actual sin revelar números ni imagen.
 */
function obtenerResumenBoletoSinCombinacion(ss) {
  try {
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos || sheetSorteos.getLastRow() < 2) {
      return { hayBoleto: false, programado: false, totalBoletos: 0 };
    }
    var lastRow = sheetSorteos.getLastRow();
    var numCols = Math.max(16, sheetSorteos.getLastColumn());
    var rows = sheetSorteos.getRange(2, 1, lastRow - 1, numCols).getValues();
    var zona = 'Europe/Madrid';

    var claveActiva = null;
    var resumenBase = null;
    var totalBoletos = 0;

    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      var combJugada = String(r[5] || '').trim();
      var combGanadora = String(r[6] || '').trim();
      var estadoPub = String(r[10] || 'PUBLICADO').trim().toUpperCase();
      if (!combJugada || combGanadora || estadoPub === 'HISTORIAL') continue;

      var fechaStr = r[1] instanceof Date
        ? Utilities.formatDate(r[1], zona, 'yyyy-MM-dd')
        : String(r[1] || '');
      var jNum = parseInt(r[0], 10) || 1;
      var cNum = parseInt(r[13], 10) || 1;
      var clave = cNum + '-' + jNum + '-' + fechaStr;

      if (!claveActiva) {
        claveActiva = clave;
        resumenBase = {
          hayBoleto: true,
          programado: estadoPub === 'PROGRAMADO',
          jornada: jNum,
          ciclo: cNum,
          fecha: fechaStr,
          fechaHoraPublicacion: String(r[11] || '').trim()
        };
      }
      if (clave === claveActiva) {
        totalBoletos++;
      }
    }
    if (resumenBase) {
      resumenBase.totalBoletos = totalBoletos;
      return resumenBase;
    }
    return { hayBoleto: false, programado: false, totalBoletos: 0 };
  } catch (e) {
    return { hayBoleto: false, programado: false, totalBoletos: 0 };
  }
}

/**
 * Valida a un socio existente por DNI/NIE (Titulares) o Teléfono Móvil (Titulares y Suplentes)
 * y devuelve su nivel de acceso según la Opción B (Titular vs Suplente).
 */
function validarAccesoSocioWeb(identificadorInput) {
  try {
    var raw = String(identificadorInput || '').trim();
    if (!raw || raw.length < 5) {
      return { success: false, notFound: false, message: 'Introduce un DNI/NIE o un teléfono válido.' };
    }

    var idUpper = raw.toUpperCase().replace(/[\s-]/g, '');
    var digitsOnly = raw.replace(/\D/g, '');
    var phoneTail = digitsOnly.length >= 9 ? digitsOnly.slice(-9) : digitsOnly;

    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return { success: false, notFound: true, message: 'No hay socios registrados aún en el censo.' };
    }

    var lastRow = sheetUsuarios.getLastRow();
    var numColsAcceso = Math.max(12, sheetUsuarios.getLastColumn());
    var datos = sheetUsuarios.getRange(2, 1, lastRow - 1, numColsAcceso).getValues();

    for (var i = 0; i < datos.length; i++) {
      var fila = datos[i];
      var nombre = String(fila[1] || '').trim();
      if (!nombre) continue;

      var apellidos = String(fila[2] || '').trim();
      var dniFila = String(fila[3] || '').trim().toUpperCase().replace(/[\s-]/g, '');
      var telDigits = String(fila[4] || '').replace(/\D/g, '');
      var telTail = telDigits.length >= 9 ? telDigits.slice(-9) : telDigits;

      var coincideDni = Boolean(dniFila && dniFila === idUpper);
      var coincideTel = Boolean(phoneTail.length >= 9 && telTail && telTail === phoneTail);

      if (coincideDni || coincideTel) {
        var estadoRaw = String(fila[10] || 'Suplente').trim();
        var estadoUpper = estadoRaw.toUpperCase();
        if (estadoUpper.indexOf('BAJA') !== -1) {
          return {
            success: false,
            notFound: false,
            baja: true,
            message: 'Tu ficha figura como BAJA definitiva conforme al Artículo 4 del Reglamento.'
          };
        }

        var rol = estadoUpper === 'TITULAR' ? 'TITULAR' : 'SUPLENTE';
        var estadoPago = String(fila[6] || 'Pendiente').trim();
        var fechaAvisoPago = String(fila[11] || '').trim();
        var cicloActual = parseInt(fila[7], 10) || 1;
        var reglamentoAceptado = fila[8] === true || fila[8] === 'TRUE' || fila[8] === 1 || fila[8] === 'SÍ';
        var conteo = obtenerConteoJugadoresPublico(ss);
        var modoCaptacionInicial = obtenerModoCaptacionInicial(ss);
        var listaPublica = obtenerListaJugadoresPublica();
        var boletosActivos = rol === 'TITULAR' ? obtenerBoletosActivosPublicos(ss) : [];
        var boletoActivo = boletosActivos.length > 0 ? boletosActivos[0] : null;
        var ultimosJugados = rol === 'TITULAR' ? obtenerUltimosBoletosJugadosPublico(ss) : [];

        return {
          success: true,
          notFound: false,
          rol: rol,
          modoCaptacionInicial: modoCaptacionInicial,
          conteoTitulares: conteo.titulares,
          conteoSuplentes: conteo.suplentes,
          listaPublica: listaPublica,
          boletoActivo: boletoActivo,
          boletosActivos: boletosActivos,
          ultimosJugados: ultimosJugados,
          user: {
            filaIndex: i + 2,
            dni: dniFila,
            telefono: String(fila[4] || '').trim(),
            nombre: nombre,
            apellidos: apellidos,
            nombreCompleto: (nombre + ' ' + apellidos).trim(),
            estadoPago: estadoPago,
            pago: estadoPago,
            fechaAvisoPago: fechaAvisoPago,
            cicloActual: cicloActual,
            reglamentoAceptado: reglamentoAceptado,
            estado: estadoRaw
          }
        };
      }
    }

    return {
      success: false,
      notFound: true,
      message: 'No encontramos ningún socio activo con ese DNI o teléfono. Si aún no te has apuntado, puedes hacerlo en el formulario.'
    };
  } catch (err) {
    return { success: false, notFound: false, message: 'Error al comprobar tu acceso: ' + err.message };
  }
}

// ============================================================================
// 4. MÓDULO 4: PANEL DE ADMINISTRADOR PROTEGIDO
// ============================================================================

function validarPasswordAdmin(password) {
  var claveReal = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD') || WEBAPP_ADMIN_CONFIG.DEFAULT_ADMIN_PASSWORD;
  return Boolean(password && String(password).trim() === String(claveReal).trim());
}

/**
 * Devuelve el array de usuarios completo sin censurar desde la pestaña 'Usuarios'
 * (Nombre, Apellidos, DNI, Teléfono, IBAN, Estado de Pago, Marca Temporal y Condición)
 * tras validar la contraseña de administrador en el servidor.
 */
function obtenerListaJugadoresAdmin(password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, error: 'Acceso denegado. Contraseña de administrador incorrecta.' };
  }

  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return { success: true, jugadores: [] };
    }

    var lastRow = sheetUsuarios.getLastRow();
    var numColsAdmin = Math.max(12, sheetUsuarios.getLastColumn());
    var rows = sheetUsuarios.getRange(2, 1, lastRow - 1, numColsAdmin).getValues();
    var listaCompleta = [];

    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var nombre = (r[1] || '').toString().trim();
      if (nombre) {
        listaCompleta.push({
          fila: i + 2,
          timestamp: formatearTimestampUsuario(r[0]),
          timestampMs: convertirTimestampAMs(r[0]),
          nombre: nombre,
          apellidos: (r[2] || '').toString().trim(),
          dni: (r[3] || '').toString().trim(),
          telefono: (r[4] || '').toString().trim(),
          iban: (r[5] || '').toString().trim(),
          pago: (r[6] || 'Pendiente').toString().trim(),
          ciclo: (r[7] || 1).toString().trim(),
          reglamento: Boolean(r[8]),
          participacion: r[9] || 0,
          estado: (r[10] || 'Suplente').toString().trim(),
          fechaAvisoPago: (r[11] || '').toString().trim()
        });
      }
    }

    return {
      success: true,
      modoCaptacionInicial: obtenerModoCaptacionInicial(ss),
      jugadores: listaCompleta
    };
  } catch (err) {
    return { success: false, error: 'Error al leer la base de datos: ' + err.message };
  }
}

/**
 * Cambia manualmente el Estado de Pago ('Pagado' / 'Pendiente') de un socio en la fila indicada.
 */
function actualizarEstadoPagoAdmin(fila, nuevoEstado, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, error: 'Acceso no autorizado.' };
  }

  try {
    var filaNum = parseInt(fila, 10);
    if (isNaN(filaNum) || filaNum < 2) {
      return { success: false, error: 'Número de fila inválido.' };
    }

    var estadoNormalizado = (nuevoEstado === 'Pagado') ? 'Pagado' : 'Pendiente';
    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    var celdaPago = sheetUsuarios.getRange(filaNum, 7);
    celdaPago.clearDataValidations();
    celdaPago.setValue(estadoNormalizado);
    if (estadoNormalizado === 'Pendiente' && sheetUsuarios.getLastColumn() >= 12) {
      sheetUsuarios.getRange(filaNum, 12).setValue('');
    }
    SpreadsheetApp.flush();

    return {
      success: true,
      fila: filaNum,
      nuevoEstado: estadoNormalizado,
      message: 'Estado de pago actualizado a "' + estadoNormalizado + '".'
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Cambia la condición de un usuario ('Titular' | 'Suplente' | 'Baja') en la pestaña 'Usuarios'.
 */
function actualizarEstadoUsuarioAdmin(fila, nuevoEstado, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, error: 'Acceso no autorizado.' };
  }

  try {
    var filaNum = parseInt(fila, 10);
    if (isNaN(filaNum) || filaNum < 2) {
      return { success: false, error: 'Número de fila inválido.' };
    }

    var raw = String(nuevoEstado || '').trim().toUpperCase();
    var normalizado = raw === 'TITULAR' ? 'Titular' : (raw.indexOf('BAJA') !== -1 ? 'Baja' : 'Suplente');

    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    var celdaEstado = sheetUsuarios.getRange(filaNum, 11);
    celdaEstado.clearDataValidations();
    celdaEstado.setValue(normalizado);

    return {
      success: true,
      fila: filaNum,
      nuevoEstado: normalizado,
      message: 'Estado del socio actualizado a "' + normalizado + '".'
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Botón Maestro del Administrador: Evalúa la lista de espera y aprueba el salto
 * al siguiente bloque oficial de apuesta múltiple ([7, 28, 44, 84, 210, 462]).
 */
function aprobarSaltoDeNivelAdmin(password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, error: 'Acceso no autorizado.' };
  }

  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetUsuarios = ss.getSheetByName('Usuarios');
    if (!sheetUsuarios || sheetUsuarios.getLastRow() < 2) {
      return { success: false, error: 'No existen registros en la hoja Usuarios.' };
    }

    var lastRow = sheetUsuarios.getLastRow();
    var rows = sheetUsuarios.getRange(2, 1, lastRow - 1, 11).getValues();
    var bloquesOficiales = [7, 28, 44, 84, 210, 462];

    var titulares = 0;
    var suplentes = [];

    for (var i = 0; i < rows.length; i++) {
      var estado = String(rows[i][10] || '').trim();
      if (estado === 'Titular') {
        titulares++;
      } else if (estado === 'Suplente') {
        suplentes.push({
          fila: i + 2,
          nombre: (rows[i][1] + ' ' + rows[i][2]).trim()
        });
      }
    }

    var siguienteBloque = null;
    for (var b = 0; b < bloquesOficiales.length; b++) {
      if (bloquesOficiales[b] > titulares) {
        siguienteBloque = bloquesOficiales[b];
        break;
      }
    }

    if (!siguienteBloque) {
      return { success: false, error: 'La peña ya alcanzó el cupo máximo oficial (462 jugadores).' };
    }

    var plazasNecesarias = siguienteBloque - titulares;
    if (suplentes.length < plazasNecesarias) {
      return {
        success: false,
        error: 'Suplentes insuficientes para saltar de ' + titulares + ' a ' + siguienteBloque + ' plazas (hacen falta ' + plazasNecesarias + ' suplentes y hay ' + suplentes.length + ').'
      };
    }

    var ascendidos = [];
    for (var s = 0; s < plazasNecesarias; s++) {
      sheetUsuarios.getRange(suplentes[s].fila, 11).setValue('Titular');
      ascendidos.push(suplentes[s].nombre);
    }

    return {
      success: true,
      nivelAnterior: titulares,
      nuevoNivel: siguienteBloque,
      plazasCubiertas: plazasNecesarias,
      ascendidos: ascendidos,
      message: 'Salto de nivel aprobado: de ' + titulares + ' a ' + siguienteBloque + ' jugadores titulares.'
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 5. MÓDULO 5: AUTOMATIZACIÓN DEL AVISO NARANJA DE RENOVACIÓN
// ============================================================================

/**
 * Lee el número de jornada actual en 'Sorteos' y calcula si la peña
 * está dentro de la ventana obligatoria de renovación (jornadas 7, 8 o 9).
 */
function obtenerJornadaActual() {
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetSorteos = ss.getSheetByName('Sorteos');
    var jornadaActual = 1;

    if (sheetSorteos && sheetSorteos.getLastRow() >= 2) {
      var val = sheetSorteos.getRange(sheetSorteos.getLastRow(), 1).getValue();
      var parsed = parseInt(val, 10);
      if (!isNaN(parsed) && parsed > 0) {
        jornadaActual = parsed;
      }
    }

    var cicloLength = WEBAPP_ADMIN_CONFIG.JORNADAS_POR_CICLO || 10;
    var jornadaEnCiclo = ((jornadaActual - 1) % cicloLength) + 1;
    var cicloActual = Math.floor((jornadaActual - 1) / cicloLength) + 1;
    var esPeriodoRenovacion = (jornadaEnCiclo >= 7 && jornadaEnCiclo <= 9);

    return {
      jornadaActual: jornadaActual,
      jornadaEnCiclo: jornadaEnCiclo,
      cicloActual: cicloActual,
      esPeriodoRenovacion: esPeriodoRenovacion,
      esUltimaJornadaPlazo: (jornadaEnCiclo === 9),
      textoBanner: 'Periodo de Renovación Activo: Jornada ' + jornadaEnCiclo + '/10. Recuerda abonar la cuota de 10€ antes de finalizar la jornada 9.'
    };
  } catch (err) {
    return {
      jornadaActual: 1,
      jornadaEnCiclo: 1,
      cicloActual: 1,
      esPeriodoRenovacion: false,
      esUltimaJornadaPlazo: false,
      textoBanner: ''
    };
  }
}

// ============================================================================
// 6. CARGA CONSOLIDADA DEL DASHBOARD DEL JUGADOR (MÁXIMO ÚLTIMOS 4 BOLETOS)
// ============================================================================

function obtenerDatosDashboard(dniInput) {
  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetTesoreria = ss.getSheetByName('Tesorería');
    var fondoApuestas = 0;
    var bolsaPremios = 0;
    var gananciaSemanal = 0;
    var cicloTesoreria = 'Ciclo 1';

    if (sheetTesoreria && sheetTesoreria.getLastRow() >= 2) {
      var numColsT = Math.max(4, sheetTesoreria.getLastColumn());
      var filaT = sheetTesoreria.getRange(2, 1, 1, Math.min(numColsT, 5)).getValues()[0];
      cicloTesoreria = (filaT[1] || 'Ciclo 1').toString();
      fondoApuestas = parseFloat(filaT[2]) || 0;
      bolsaPremios = parseFloat(filaT[3]) || 0;
      gananciaSemanal = filaT.length >= 5 ? (parseFloat(filaT[4]) || 0) : 0;
    }

    var sheetSorteos = ss.getSheetByName('Sorteos');
    var listaSorteos = [];
    if (sheetSorteos && sheetSorteos.getLastRow() >= 2) {
      var lastRowS = sheetSorteos.getLastRow();
      var datosS = sheetSorteos.getRange(2, 1, lastRowS - 1, 10).getValues();
      var limiteInicio = Math.max(0, datosS.length - 4);
      for (var s = datosS.length - 1; s >= limiteInicio; s--) {
        var filaS = datosS[s];
        var fechaStr = (filaS[1] instanceof Date)
          ? Utilities.formatDate(filaS[1], 'Europe/Madrid', 'dd/MM/yyyy')
          : (filaS[1] || '').toString();

        listaSorteos.push({
          jornada: parseInt(filaS[0], 10) || (s + 1),
          fecha: fechaStr,
          resguardo: (filaS[2] || '').toString(),
          fotoResguardo: normalizarUrlImagenDrive(filaS[3]),
          importeJugado: parseFloat(filaS[4]) || 0,
          combinacionJugada: (filaS[5] || '').toString(),
          combinacionGanadora: (filaS[6] || '').toString(),
          aciertos: filaS[7] !== '' ? parseInt(filaS[7], 10) : null,
          cantidadPremiada: parseFloat(filaS[8]) || 0,
          premioMenor: parseFloat(filaS[9]) || 0
        });
      }
    }

    var jornadaInfo = obtenerJornadaActual();
    var modoCaptacionInicial = obtenerModoCaptacionInicial(ss);
    var boletosActivos = obtenerBoletosActivosPublicos(ss);
    var userData = null;
    if (dniInput) {
      var val = validarLoginDNI(dniInput);
      if (val.success) {
        userData = val.user;
      }
    }

    return {
      success: true,
      data: {
        tesoreria: {
          ciclo: cicloTesoreria,
          fondoApuestas: fondoApuestas,
          bolsaPremios: bolsaPremios,
          gananciaSemanal: gananciaSemanal
        },
        jornadaInfo: jornadaInfo,
        modoCaptacionInicial: modoCaptacionInicial,
        boletosActivos: boletosActivos,
        sorteos: listaSorteos,
        ultimoSorteo: listaSorteos.length > 0 ? listaSorteos[0] : null,
        usuario: userData
      }
    };
  } catch (err) {
    return { success: false, message: 'Error al cargar dashboard: ' + err.message };
  }
}

/**
 * Localiza la hoja de cálculo principal del proyecto
 */
function obtenerSpreadsheetPeña() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (e) {}
  }

  try {
    var ssActivo = SpreadsheetApp.getActiveSpreadsheet();
    if (ssActivo) return ssActivo;
  } catch (e) {}

  if (WEBAPP_ADMIN_CONFIG.DEFAULT_SPREADSHEET_ID) {
    try {
      return SpreadsheetApp.openById(WEBAPP_ADMIN_CONFIG.DEFAULT_SPREADSHEET_ID);
    } catch (e2) {}
  }

  var files = DriveApp.getFilesByName('Primitiva Tordueles - Base de Datos');
  if (files.hasNext()) {
    return SpreadsheetApp.openById(files.next().getId());
  }

  throw new Error('No se encontró la hoja "Primitiva Tordueles - Base de Datos".');
}

/**
 * Convierte cualquier URL de Google Drive (/file/d/..., /uc?export=view&id=...) en una URL directa de miniatura de alta resolución
 * compatible con etiquetas <img> en navegadores móviles y WhatsApp.
 */
function normalizarUrlImagenDrive(rawUrl) {
  var str = String(rawUrl || '').trim();
  if (!str) return '';
  if (str.indexOf('data:') === 0) return str;
  var matchFile = str.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  var matchId = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  var matchLh3 = str.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/);
  var fileId = (matchFile && matchFile[1]) || (matchId && matchId[1]) || (matchLh3 && matchLh3[1]) || '';
  if (!fileId && /^[a-zA-Z0-9_-]{20,}$/.test(str)) {
    fileId = str;
  }
  if (fileId) {
    return 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600';
  }
  return str;
}

/**
 * Devuelve TODOS los boletos activos sellados de la jornada más reciente que ya han alcanzado
 * su fecha/hora de publicación (soporte multi-boleto en «Mi Jugada»).
 */
function obtenerBoletosActivosPublicos(ss) {
  try {
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos || sheetSorteos.getLastRow() < 2) return [];

    var lastRow = sheetSorteos.getLastRow();
    var numCols = Math.max(18, sheetSorteos.getLastColumn());
    var rows = sheetSorteos.getRange(2, 1, lastRow - 1, numCols).getValues();
    var ahora = new Date();
    var zona = 'Europe/Madrid';

    var claveJornadaObjetivo = null;
    var seleccionados = [];

    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      var combJugada = String(r[5] || '').trim();
      var combGanadora = String(r[6] || '').trim();
      var estadoPub = String(r[10] || 'PUBLICADO').trim().toUpperCase();
      if (!combJugada || combGanadora || estadoPub === 'HISTORIAL') continue;

      var fechaStr = r[1] instanceof Date
        ? Utilities.formatDate(r[1], zona, 'yyyy-MM-dd')
        : String(r[1] || '').trim();
      var jNum = parseInt(r[0], 10) || 1;
      var cNum = parseInt(r[13], 10) || 1;
      var clave = cNum + '-' + jNum + '-' + fechaStr;

      if (!claveJornadaObjetivo) {
        claveJornadaObjetivo = clave;
      } else if (clave !== claveJornadaObjetivo) {
        continue;
      }

      var fechaHoraPub = String(r[11] || '').trim();
      if (estadoPub === 'PROGRAMADO') {
        if (!fechaHoraPub) continue;
        var dtPub = new Date(fechaHoraPub.replace(' ', 'T') + ':00');
        if (isNaN(dtPub.getTime()) || ahora.getTime() < dtPub.getTime()) {
          continue;
        }
      }

      var ticketId = String(r[16] || '').trim() || ('gas-act-' + fechaStr + '-j' + jNum + '-c' + cNum + '-r' + i);
      seleccionados.push({
        id: ticketId,
        jornada: jNum,
        fecha: fechaStr,
        fotoResguardo: normalizarUrlImagenDrive(r[3]),
        importeJugado: parseFloat(r[4]) || 0,
        combinacionJugada: combJugada,
        modalidad: String(r[17] || '').trim(),
        ciclo: cNum,
        reintegro: r[14] !== '' && r[14] !== undefined ? parseInt(r[14], 10) : 0,
        jugadoresActivos: parseInt(r[15], 10) || 0,
        fechaHoraPublicacion: fechaHoraPub
      });
    }

    return seleccionados.reverse();
  } catch (e) {
    return [];
  }
}

/**
 * Devuelve el primer boleto pendiente de escrutinio publicado (compatibilidad retroactiva).
 */
function obtenerBoletoActivoPublico(ss) {
  var list = obtenerBoletosActivosPublicos(ss);
  return list.length > 0 ? list[0] : null;
}

/**
 * Devuelve todos los boletos correspondientes como máximo a las últimas 4 jornadas ya jugadas/pasadas
 * (únicamente datos numéricos, sin imagen del boleto), ordenados del más reciente al más antiguo.
 */
function obtenerUltimosBoletosJugadosPublico(ss) {
  try {
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos || sheetSorteos.getLastRow() < 2) return [];

    var lastRow = sheetSorteos.getLastRow();
    var numCols = Math.max(18, sheetSorteos.getLastColumn());
    var rows = sheetSorteos.getRange(2, 1, lastRow - 1, numCols).getValues();
    var zona = 'Europe/Madrid';

    var allParsedRows = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var combJugada = String(r[5] || '').trim();
      if (!combJugada) continue;

      var fechaStr = r[1] instanceof Date
        ? Utilities.formatDate(r[1], zona, 'yyyy-MM-dd')
        : String(r[1] || '').trim();
      var jornadaNum = parseInt(r[0], 10) || 1;
      var cicloNum = parseInt(r[13], 10) || 1;
      var claveFila = cicloNum + '-' + jornadaNum + '-' + fechaStr;
      var combGanadora = String(r[6] || '').trim();

      var aciertosVal = (r[7] !== '' && r[7] !== null && r[7] !== undefined && !isNaN(parseInt(r[7], 10)))
        ? parseInt(r[7], 10)
        : null;
      var premioVal = parseFloat(r[8]) || 0;
      var idStored = String(r[16] || '').trim();

      allParsedRows.push({
        id: idStored || ('gas-hist-' + fechaStr + '-j' + jornadaNum + '-c' + cicloNum + '-r' + i),
        jornada: jornadaNum,
        ciclo: cicloNum,
        fecha: fechaStr,
        importeJugado: parseFloat(r[4]) || 0,
        combinacionJugada: combJugada,
        modalidad: String(r[17] || '').trim(),
        combinacionGanadora: combGanadora,
        aciertos: aciertosVal,
        cantidadPremiada: premioVal,
        reintegro: (r[14] !== '' && r[14] !== undefined && r[14] !== null) ? parseInt(r[14], 10) : 0,
        jugadoresActivos: parseInt(r[15], 10) || 0,
        fotoResguardo: '',
        _claveJornada: claveFila,
        _rowOrder: i
      });
    }

    allParsedRows.sort(function (a, b) {
      var ta = a.fecha ? new Date(a.fecha).getTime() : 0;
      var tb = b.fecha ? new Date(b.fecha).getTime() : 0;
      if (isNaN(ta)) ta = 0;
      if (isNaN(tb)) tb = 0;
      if (tb !== ta) return tb - ta;
      if (b.ciclo !== a.ciclo) return b.ciclo - a.ciclo;
      if (b.jornada !== a.jornada) return b.jornada - a.jornada;
      return b._rowOrder - a._rowOrder;
    });

    if (allParsedRows.length === 0) return [];

    // La jornada activa actual es estrictamente la más reciente (primer elemento tras ordenar newest first)
    var claveActivaActual = allParsedRows[0]._claveJornada;

    var jornadasUnicas = [];
    var resultado = [];
    for (var idx = 0; idx < allParsedRows.length; idx++) {
      var it = allParsedRows[idx];
      // Excluir estrictamente la jornada activa/en curso actual
      if (it._claveJornada === claveActivaActual) {
        continue;
      }
      if (jornadasUnicas.indexOf(it._claveJornada) === -1) {
        if (jornadasUnicas.length >= 1) break;
        jornadasUnicas.push(it._claveJornada);
      }
      delete it._rowOrder;
      delete it._claveJornada;
      resultado.push(it);
    }

    return resultado;
  } catch (e) {
    return [];
  }
}

/**
 * Elimina un resguardo activo concreto de la hoja 'Sorteos' por su ID o índice.
 */
function eliminarBoletoActivoDesdeWeb(ticketId, password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  try {
    var targetId = String(ticketId || '').trim();
    if (!targetId) {
      return { success: false, message: 'ID de boleto no indicado.' };
    }
    var ss = obtenerSpreadsheetPeña();
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos || sheetSorteos.getLastRow() < 2) {
      return { success: false, message: 'No existen boletos en Sorteos.' };
    }
    var lastRow = sheetSorteos.getLastRow();
    var numCols = Math.max(17, sheetSorteos.getLastColumn());
    var rows = sheetSorteos.getRange(2, 1, lastRow - 1, numCols).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][16] || '').trim() === targetId) {
        sheetSorteos.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { success: true, message: 'Resguardo eliminado correctamente.' };
      }
    }
    return { success: false, message: 'No se encontró el resguardo indicado.' };
  } catch (err) {
    return { success: false, message: 'Error eliminando boleto: ' + err.message };
  }
}

/**
 * Guarda un resguardo programado o inmediato en la hoja 'Sorteos' y sube la imagen a Google Drive.
 * Soporta múltiples resguardos en una misma jornada; al programar o publicar una nueva jornada diferente,
 * retira automáticamente las imágenes de la jornada anterior y las pasa al historial numérico ("Últimos Jugados").
 */
function guardarOProgramarBoletoDesdeWeb(datos) {
  try {
    if (!datos || !datos.combinacion || !datos.fechaSorteo) {
      return { success: false, message: 'Faltan datos obligatorios del boleto.' };
    }

    var ss = obtenerSpreadsheetPeña();
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos) {
      return { success: false, message: 'No existe la pestaña "Sorteos".' };
    }

    // Asegurar cabeceras extendidas en K..R si no existen
    if (sheetSorteos.getLastColumn() < 18) {
      sheetSorteos.getRange(1, 11, 1, 8).setValues([[
        'Estado Publicación', 'FechaHora Publicación', 'WhatsApp Enviado', 'Ciclo', 'Reintegro', 'Jugadores Activos', 'ID Boleto', 'Modalidad'
      ]]);
    }

    var driveImageUrl = normalizarUrlImagenDrive(datos.imagenUrl);
    if (datos.imagenBase64 && String(datos.imagenBase64).indexOf('data:') === 0) {
      try {
        var partes = String(datos.imagenBase64).split(',');
        var mimeMatch = partes[0].match(/data:([^;]+);base64/);
        var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
        var bytes = Utilities.base64Decode(partes[1]);
        var ext = mimeType.indexOf('png') !== -1 ? 'png' : (mimeType.indexOf('pdf') !== -1 ? 'pdf' : 'jpg');
        var nombreArchivo = datos.fileName || ('resguardo_j' + datos.jornada + '_' + datos.fechaSorteo + '.' + ext);
        var blob = Utilities.newBlob(bytes, mimeType, nombreArchivo);

        var folderId = PropertiesService.getScriptProperties().getProperty('RESGUARDOS_FOLDER_ID');
        var folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
        var file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        driveImageUrl = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
      } catch (eDrive) {
        Logger.log('Aviso subiendo resguardo a Drive: ' + eDrive.message);
      }
    }

    var publicarAhora = Boolean(datos.publicarAhora);
    var estadoPub = publicarAhora ? 'PUBLICADO' : 'PROGRAMADO';
    var fechaHoraPub = String(datos.fechaSorteo) + ' ' + String(datos.horaPublicacion || '20:35');
    var enviandoWhatsAppAhora = false;
    var jornadaNum = parseInt(datos.jornada, 10) || 1;
    var fechaTarget = String(datos.fechaSorteo);
    var ticketId = String(datos.id || ('tkt-' + new Date().getTime())).trim();
    var modalidadStr = String(datos.modalidad || '').trim();
    var reemplazarExistente = Boolean(datos.reemplazarExistente);

    var lastRowS = sheetSorteos.getLastRow();
    var nuevaFila = lastRowS + 1;
    var primeraFilaLibre = null;
    var coincidenciaDirecta = false;

    if (lastRowS >= 2) {
      var numColsEx = Math.max(18, sheetSorteos.getLastColumn());
      var existentes = sheetSorteos.getRange(2, 1, lastRowS - 1, numColsEx).getValues();
      for (var rIdx = 0; rIdx < existentes.length; rIdx++) {
        var jRaw = String(existentes[rIdx][0] || '').trim();
        var fRaw = existentes[rIdx][1];
        var combRaw = String(existentes[rIdx][5] || '').trim();
        var idExist = String(existentes[rIdx][16] || '').trim();
        var jExist = parseInt(jRaw, 10);
        var fExist = fRaw instanceof Date
          ? Utilities.formatDate(fRaw, 'Europe/Madrid', 'yyyy-MM-dd')
          : String(fRaw || '').trim();

        var filaVacia = !jRaw && !fExist && !combRaw;
        if (filaVacia) {
          // Limpiar restos de fórmulas #ERROR! en columna J de filas vacías
          if (existentes[rIdx][9] !== '' && existentes[rIdx][9] !== null) {
            sheetSorteos.getRange(rIdx + 2, 10).clearContent();
          }
          if (primeraFilaLibre === null) {
            primeraFilaLibre = rIdx + 2;
          }
          continue;
        }

        if ((idExist && idExist === ticketId) || (reemplazarExistente && jExist === jornadaNum && fExist === fechaTarget)) {
          nuevaFila = rIdx + 2;
          primeraFilaLibre = null;
          coincidenciaDirecta = true;
          break;
        }
      }
      if (!coincidenciaDirecta && primeraFilaLibre !== null) {
        nuevaFila = primeraFilaLibre;
      }

      // Retirar imagen y pasar a HISTORIAL únicamente los boletos de jornadas anteriores/diferentes a la nueva jornada
      for (var prevIdx = 0; prevIdx < existentes.length; prevIdx++) {
        var filaPrev = prevIdx + 2;
        if (filaPrev === nuevaFila) continue;
        var combPrev = String(existentes[prevIdx][5] || '').trim();
        if (!combPrev) continue;

        var jPrev = parseInt(existentes[prevIdx][0], 10);
        var fPrevRaw = existentes[prevIdx][1];
        var fPrev = fPrevRaw instanceof Date
          ? Utilities.formatDate(fPrevRaw, 'Europe/Madrid', 'yyyy-MM-dd')
          : String(fPrevRaw || '').trim();

        if (jPrev === jornadaNum && fPrev === fechaTarget) {
          // Mismo sorteo/jornada: conservar activo/programado como resguardo hermano en «Mi Jugada»
          continue;
        }

        var estadoPrev = String(existentes[prevIdx][10] || '').trim().toUpperCase();
        if (estadoPrev !== 'HISTORIAL') {
          sheetSorteos.getRange(filaPrev, 11).setValue('HISTORIAL');
        }
        if (String(existentes[prevIdx][3] || '').trim() !== '') {
          sheetSorteos.getRange(filaPrev, 4).clearContent();
        }
      }
    }

    sheetSorteos.getRange(nuevaFila, 1).setValue(jornadaNum);
    sheetSorteos.getRange(nuevaFila, 2).setNumberFormat('@').setValue(fechaTarget);
    sheetSorteos.getRange(nuevaFila, 3).setValue('Resguardo J' + jornadaNum + (modalidadStr ? ' · ' + modalidadStr : ''));
    if (driveImageUrl) {
      sheetSorteos.getRange(nuevaFila, 4).setValue(driveImageUrl);
    }
    sheetSorteos.getRange(nuevaFila, 5).setValue(parseFloat(datos.importe) || 0);
    sheetSorteos.getRange(nuevaFila, 6).setValue(String(datos.combinacion));
    var premioExistenteI = parseFloat(sheetSorteos.getRange(nuevaFila, 9).getValue());
    var valorPremioMenor = !isNaN(premioExistenteI)
      ? (premioExistenteI <= 2000 ? premioExistenteI : 0)
      : 0;
    sheetSorteos.getRange(nuevaFila, 10).setValue(valorPremioMenor).setNumberFormat('#,##0.00 €');
    sheetSorteos.getRange(nuevaFila, 11).setValue(estadoPub);
    sheetSorteos.getRange(nuevaFila, 12).setNumberFormat('@').setValue(fechaHoraPub);
    sheetSorteos.getRange(nuevaFila, 13).setValue(publicarAhora ? 'SÍ' : 'NO');
    sheetSorteos.getRange(nuevaFila, 14).setValue(parseInt(datos.ciclo, 10) || 1);
    sheetSorteos.getRange(nuevaFila, 15).setValue(parseInt(datos.reintegro, 10) || 0);
    sheetSorteos.getRange(nuevaFila, 16).setValue(parseInt(datos.jugadoresActivos, 10) || 0);
    sheetSorteos.getRange(nuevaFila, 17).setValue(ticketId);
    sheetSorteos.getRange(nuevaFila, 18).setValue(modalidadStr);

    if (publicarAhora) {
      enviandoWhatsAppAhora = true;
      enviarBoletoDeFilaPorWhatsApp(sheetSorteos, nuevaFila);
    }

    var ultimosJugados = obtenerUltimosBoletosJugadosPublico(ss);
    var boletosActivos = obtenerBoletosActivosPublicos(ss);

    return {
      success: true,
      id: ticketId,
      estado: estadoPub,
      fechaHoraPublicacion: fechaHoraPub,
      driveImageUrl: driveImageUrl,
      boletosActivos: boletosActivos,
      ultimosJugados: ultimosJugados,
      whatsappEnviadoAhora: enviandoWhatsAppAhora,
      message: publicarAhora
        ? 'Resguardo publicado y enviado a WhatsApp.'
        : 'Resguardo programado en Google Sheets para el ' + fechaHoraPub + '.'
    };
  } catch (err) {
    return { success: false, message: 'Error programando boleto: ' + err.message };
  }
}

/**
 * Guarda o programa en un único lote TODOS los resguardos múltiples de una misma jornada
 * (action: 'programarJornadaMultiple'), archivando las imágenes anteriores a HISTORIAL.
 */
function guardarOProgramarJornadaMultipleDesdeWeb(datos) {
  try {
    if (!datos || !Array.isArray(datos.boletos) || datos.boletos.length === 0 || !datos.fechaSorteo) {
      return { success: false, message: 'Debes enviar al menos un boleto válido y la fecha del sorteo.' };
    }

    var ss = obtenerSpreadsheetPeña();
    var sheetSorteos = ss.getSheetByName('Sorteos');
    if (!sheetSorteos) {
      return { success: false, message: 'No existe la pestaña "Sorteos".' };
    }

    if (sheetSorteos.getLastColumn() < 18) {
      sheetSorteos.getRange(1, 11, 1, 8).setValues([[
        'Estado Publicación', 'FechaHora Publicación', 'WhatsApp Enviado', 'Ciclo', 'Reintegro', 'Jugadores Activos', 'ID Boleto', 'Modalidad'
      ]]);
    }

    var jornadaNum = parseInt(datos.jornada, 10) || 1;
    var cicloNum = parseInt(datos.ciclo, 10) || 1;
    var fechaTarget = String(datos.fechaSorteo).trim();
    var horaPub = String(datos.horaPublicacion || '20:35').trim();
    var publicarAhora = Boolean(datos.publicarAhora);
    var estadoPub = publicarAhora ? 'PUBLICADO' : 'PROGRAMADO';
    var fechaHoraPub = fechaTarget + ' ' + horaPub;
    var jugadoresActivos = parseInt(datos.jugadoresActivos, 10) || 0;
    var totalBoletos = datos.boletos.length;

    var idsEntrantes = {};
    for (var bCheck = 0; bCheck < totalBoletos; bCheck++) {
      var rawId = String(datos.boletos[bCheck].id || '').trim();
      if (rawId) idsEntrantes[rawId] = true;
    }

    // 1. Archivar jornadas anteriores (quitar imagen y pasar a HISTORIAL) y limpiar filas huérfanas de la misma jornada si reemplazamos el lote
    var lastRowS = sheetSorteos.getLastRow();
    if (lastRowS >= 2) {
      var numColsEx = Math.max(18, sheetSorteos.getLastColumn());
      var existentes = sheetSorteos.getRange(2, 1, lastRowS - 1, numColsEx).getValues();
      var filasAEliminar = [];

      for (var prevIdx = 0; prevIdx < existentes.length; prevIdx++) {
        var filaPrev = prevIdx + 2;
        var combPrev = String(existentes[prevIdx][5] || '').trim();
        if (!combPrev) continue;

        var jPrev = parseInt(existentes[prevIdx][0], 10);
        var cPrev = parseInt(existentes[prevIdx][13], 10) || 1;
        var fPrevRaw = existentes[prevIdx][1];
        var fPrev = fPrevRaw instanceof Date
          ? Utilities.formatDate(fPrevRaw, 'Europe/Madrid', 'yyyy-MM-dd')
          : String(fPrevRaw || '').trim();
        var idPrev = String(existentes[prevIdx][16] || '').trim();

        if (jPrev === jornadaNum && cPrev === cicloNum && fPrev === fechaTarget) {
          if (!idPrev || !idsEntrantes[idPrev]) {
            filasAEliminar.push(filaPrev);
          }
          continue;
        }

        var estadoPrev = String(existentes[prevIdx][10] || '').trim().toUpperCase();
        if (estadoPrev !== 'HISTORIAL') {
          sheetSorteos.getRange(filaPrev, 11).setValue('HISTORIAL');
        }
        if (String(existentes[prevIdx][3] || '').trim() !== '') {
          sheetSorteos.getRange(filaPrev, 4).clearContent();
        }
      }

      for (var dIdx = filasAEliminar.length - 1; dIdx >= 0; dIdx--) {
        sheetSorteos.deleteRow(filasAEliminar[dIdx]);
      }
    }

    // 2. Insertar o actualizar cada boleto del lote
    var results = [];
    var filasWhatsApp = [];
    var folderId = PropertiesService.getScriptProperties().getProperty('RESGUARDOS_FOLDER_ID');
    var folder = null;

    for (var i = 0; i < totalBoletos; i++) {
      var item = datos.boletos[i];
      if (!item || !item.combinacion) continue;

      var ticketId = String(item.id || ('tkt-' + new Date().getTime() + '-' + (i + 1))).trim();
      var modalidadStr = String(item.modalidad || '').trim();
      var driveImageUrl = normalizarUrlImagenDrive(item.imagenUrl);

      if (item.imagenBase64 && String(item.imagenBase64).indexOf('data:') === 0) {
        try {
          if (!folder) {
            folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getRootFolder();
          }
          var partes = String(item.imagenBase64).split(',');
          var mimeMatch = partes[0].match(/data:([^;]+);base64/);
          var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
          var bytes = Utilities.base64Decode(partes[1]);
          var ext = mimeType.indexOf('png') !== -1 ? 'png' : (mimeType.indexOf('pdf') !== -1 ? 'pdf' : 'jpg');
          var nombreArchivo = item.fileName || ('resguardo_j' + jornadaNum + '_b' + (i + 1) + '_' + fechaTarget + '.' + ext);
          var blob = Utilities.newBlob(bytes, mimeType, nombreArchivo);
          var file = folder.createFile(blob);
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          driveImageUrl = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
        } catch (eDriveBatch) {
          Logger.log('Aviso subiendo resguardo lote a Drive (' + (i + 1) + '): ' + eDriveBatch.message);
        }
      }

      var curLastRow = sheetSorteos.getLastRow();
      var filaDestino = curLastRow + 1;
      var primeraLibre = null;
      var matchRow = null;

      if (curLastRow >= 2) {
        var rowsCur = sheetSorteos.getRange(2, 1, curLastRow - 1, Math.max(18, sheetSorteos.getLastColumn())).getValues();
        for (var rC = 0; rC < rowsCur.length; rC++) {
          var jR = String(rowsCur[rC][0] || '').trim();
          var fR = String(rowsCur[rC][1] || '').trim();
          var cR = String(rowsCur[rC][5] || '').trim();
          var idR = String(rowsCur[rC][16] || '').trim();
          if (!jR && !fR && !cR) {
            if (rowsCur[rC][9] !== '' && rowsCur[rC][9] !== null) {
              sheetSorteos.getRange(rC + 2, 10).clearContent();
            }
            if (primeraLibre === null) primeraLibre = rC + 2;
            continue;
          }
          if (idR && idR === ticketId) {
            matchRow = rC + 2;
            break;
          }
        }
      }

      if (matchRow !== null) {
        filaDestino = matchRow;
      } else if (primeraLibre !== null) {
        filaDestino = primeraLibre;
      }

      sheetSorteos.getRange(filaDestino, 1).setValue(jornadaNum);
      sheetSorteos.getRange(filaDestino, 2).setNumberFormat('@').setValue(fechaTarget);
      sheetSorteos.getRange(filaDestino, 3).setValue(
        'Resguardo J' + jornadaNum + (totalBoletos > 1 ? ' (' + (i + 1) + '/' + totalBoletos + ')' : '') + (modalidadStr ? ' · ' + modalidadStr : '')
      );
      if (driveImageUrl) {
        sheetSorteos.getRange(filaDestino, 4).setValue(driveImageUrl);
      }
      sheetSorteos.getRange(filaDestino, 5).setValue(parseFloat(item.importe) || 0);
      sheetSorteos.getRange(filaDestino, 6).setValue(String(item.combinacion));
      var premioExistI = parseFloat(sheetSorteos.getRange(filaDestino, 9).getValue());
      var valPremioMenor = !isNaN(premioExistI) ? (premioExistI <= 2000 ? premioExistI : 0) : 0;
      sheetSorteos.getRange(filaDestino, 10).setValue(valPremioMenor).setNumberFormat('#,##0.00 €');
      sheetSorteos.getRange(filaDestino, 11).setValue(estadoPub);
      sheetSorteos.getRange(filaDestino, 12).setNumberFormat('@').setValue(fechaHoraPub);
      sheetSorteos.getRange(filaDestino, 13).setValue(publicarAhora ? 'SÍ' : 'NO');
      sheetSorteos.getRange(filaDestino, 14).setValue(cicloNum);
      sheetSorteos.getRange(filaDestino, 15).setValue(parseInt(item.reintegro, 10) || 0);
      sheetSorteos.getRange(filaDestino, 16).setValue(jugadoresActivos);
      sheetSorteos.getRange(filaDestino, 17).setValue(ticketId);
      sheetSorteos.getRange(filaDestino, 18).setValue(modalidadStr);

      filasWhatsApp.push({ fila: filaDestino, indice: i + 1 });
      results.push({ id: ticketId, driveImageUrl: driveImageUrl, modalidad: modalidadStr });
    }

    SpreadsheetApp.flush();

    var whatsappEnviadoAhora = false;
    if (publicarAhora && filasWhatsApp.length > 0) {
      whatsappEnviadoAhora = true;
      for (var w = 0; w < filasWhatsApp.length; w++) {
        enviarBoletoDeFilaPorWhatsApp(sheetSorteos, filasWhatsApp[w].fila, filasWhatsApp[w].indice, totalBoletos);
      }
    }

    var ultimosJugados = obtenerUltimosBoletosJugadosPublico(ss);
    var boletosActivos = obtenerBoletosActivosPublicos(ss);

    return {
      success: true,
      estado: estadoPub,
      fechaHoraPublicacion: fechaHoraPub,
      totalBoletos: totalBoletos,
      results: results,
      boletosActivos: boletosActivos,
      ultimosJugados: ultimosJugados,
      whatsappEnviadoAhora: whatsappEnviadoAhora,
      message: publicarAhora
        ? totalBoletos + ' resguardo(s) publicados y enviados a WhatsApp.'
        : totalBoletos + ' resguardo(s) programados en Google Sheets para el ' + fechaHoraPub + '.'
    };
  } catch (err) {
    return { success: false, message: 'Error programando jornada múltiple: ' + err.message };
  }
}

// ============================================================================
// 7. MOTOR DE ESCRUTINIO DEL CICLO Y REGISTRO MANUAL DE PREMIOS (PANEL ADMIN)
// ============================================================================

/**
 * Llamada invocada desde el bloque "Escrutinio del Ciclo" del Panel Admin.
 */
function obtenerEscrutinioDelCiclo() {
  return ejecutarEscrutinioAutomatico();
}

/**
 * Registra manualmente en la base de datos ('Sorteos' + 'Tesorería') el premio oficial en euros.
 * Invocada directamente mediante google.script.run.guardarPremioManual(cantidad).
 */
function guardarPremioManual(cantidad, datosOpcionales) {
  return guardarPremioManualEnBaseDeDatos(cantidad, datosOpcionales);
}

/**
 * Actualiza manualmente el Bote General de Premios (y opcionalmente la Ganancia Semanal) en la pestaña 'Tesorería'.
 * Invocada desde el Panel Admin (REST o google.script.run).
 */
function actualizarBotePremios(nuevoImporte, password, nuevaGananciaSemanal) {
  if (password !== undefined && !validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  return actualizarBotePremiosEnBaseDeDatos(nuevoImporte, nuevaGananciaSemanal);
}

/**
 * Registra la Ganancia Semanal y la suma al Bote General (o edita solo la cifra semanal) en 'Tesorería'.
 */
function sumarGananciaSemanal(cantidadSemanal, modo, password) {
  if (password !== undefined && !validarPasswordAdmin(password)) {
    return { success: false, message: 'Acceso no autorizado.' };
  }
  return sumarGananciaSemanalEnBaseDeDatos(cantidadSemanal, modo);
}

/**
 * Guarda o actualiza el Token FCM de notificaciones Push del dispositivo asociado al DNI del socio.
 */
function registrarTokenFCMUsuario(datos) {
  try {
    var dni = String((datos && (datos.dniUsuario || datos.dni)) || '').trim().toUpperCase().replace(/[\s-]/g, '');
    var token = String((datos && datos.token) || '').trim();
    var plataforma = String((datos && datos.plataforma) || 'PWA Web').trim();

    if (!token) {
      return { success: false, message: 'Token FCM vacío.' };
    }

    var ss = obtenerSpreadsheetPeña();
    var sheetTokens = ss.getSheetByName('Tokens FCM');
    if (!sheetTokens) {
      sheetTokens = ss.insertSheet('Tokens FCM');
      sheetTokens.getRange(1, 1, 1, 4).setValues([['Fecha Registro', 'DNI', 'Token FCM', 'Dispositivo']]);
      sheetTokens.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#0A2540').setFontColor('#FFFFFF');
      sheetTokens.setFrozenRows(1);
    }

    var ahoraStr = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm:ss');
    var lastRow = sheetTokens.getLastRow();
    if (lastRow >= 2) {
      var rows = sheetTokens.getRange(2, 1, lastRow - 1, 3).getValues();
      for (var i = 0; i < rows.length; i++) {
        var rowDni = String(rows[i][1] || '').trim().toUpperCase().replace(/[\s-]/g, '');
        var rowToken = String(rows[i][2] || '').trim();
        if (rowToken === token || (dni && rowDni === dni)) {
          sheetTokens.getRange(i + 2, 1, 1, 4).setValues([[ahoraStr, dni || rowDni, token, plataforma]]);
          return { success: true, updated: true, message: 'Token FCM actualizado correctamente.' };
        }
      }
    }

    sheetTokens.appendRow([ahoraStr, dni, token, plataforma]);
    return { success: true, updated: false, message: 'Token FCM registrado correctamente.' };
  } catch (err) {
    return { success: false, message: 'Error registrando token FCM: ' + err.message };
  }
}

/**
 * Registra o actualiza un dispositivo en la pestaña 'Instalaciones App' para que el Admin
 * sepa cuántas personas tienen instalada la PWA y quiénes están identificados.
 */
function registrarInstalacionPWADesdeWeb(datos) {
  try {
    var deviceId = String((datos && datos.deviceId) || '').trim();
    if (!deviceId) {
      return { success: false, message: 'deviceId requerido.' };
    }

    var modoRaw = String((datos && datos.modo) || 'Navegador Web').trim();
    var esInstalada = modoRaw.toLowerCase().indexOf('instalada') !== -1 || modoRaw.toLowerCase().indexOf('pwa') !== -1;
    var modoNormalizado = esInstalada ? 'App Instalada (PWA)' : 'Navegador Web';
    var plataforma = String((datos && datos.plataforma) || 'Desconocido').trim();
    var dni = String((datos && datos.dni) || '').trim().toUpperCase().replace(/[\s-]/g, '');
    var nombre = String((datos && datos.nombre) || '').trim();

    var ss = obtenerSpreadsheetPeña();

    // Si viene DNI sin nombre, intentar completar el nombre automáticamente desde 'Usuarios'
    if (dni && !nombre) {
      var sheetUsuarios = ss.getSheetByName('Usuarios');
      if (sheetUsuarios && sheetUsuarios.getLastRow() >= 2) {
        var uRows = sheetUsuarios.getRange(2, 2, sheetUsuarios.getLastRow() - 1, 3).getValues();
        for (var u = 0; u < uRows.length; u++) {
          var uDni = String(uRows[u][2] || '').trim().toUpperCase().replace(/[\s-]/g, '');
          if (uDni && uDni === dni) {
            nombre = (String(uRows[u][0] || '').trim() + ' ' + String(uRows[u][1] || '').trim()).trim();
            break;
          }
        }
      }
    }

    var sheetInst = ss.getSheetByName('Instalaciones App');
    if (!sheetInst) {
      sheetInst = ss.insertSheet('Instalaciones App');
      sheetInst.getRange(1, 1, 1, 7).setValues([[
        'ID Dispositivo', 'Primera Instalación / Visita', 'Último Acceso', 'Modo', 'Plataforma', 'DNI', 'Nombre'
      ]]);
      sheetInst.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#0A2540').setFontColor('#FFFFFF');
      sheetInst.setFrozenRows(1);
    }

    var ahoraStr = Utilities.formatDate(new Date(), 'Europe/Madrid', 'dd/MM/yyyy HH:mm:ss');
    var lastRow = sheetInst.getLastRow();

    if (lastRow >= 2) {
      var rows = sheetInst.getRange(2, 1, lastRow - 1, 7).getValues();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i][0] || '').trim() === deviceId) {
          var fila = i + 2;
          var modoActual = String(rows[i][3] || '').trim();
          var modoFinal = (modoActual === 'App Instalada (PWA)' || esInstalada)
            ? 'App Instalada (PWA)'
            : modoNormalizado;
          var dniFinal = dni || String(rows[i][5] || '').trim();
          var nombreFinal = nombre || String(rows[i][6] || '').trim();

          sheetInst.getRange(fila, 3, 1, 5).setValues([[
            ahoraStr,
            modoFinal,
            plataforma || String(rows[i][4] || ''),
            dniFinal,
            nombreFinal
          ]]);
          return { success: true, updated: true, modo: modoFinal };
        }
      }
    }

    sheetInst.appendRow([deviceId, ahoraStr, ahoraStr, modoNormalizado, plataforma, dni, nombre]);
    return { success: true, updated: false, modo: modoNormalizado };
  } catch (err) {
    return { success: false, message: 'Error registrando instalación: ' + err.message };
  }
}

/**
 * Devuelve al Panel Admin la lista completa de instalaciones y dispositivos registrados.
 */
function obtenerInstalacionesAdmin(password) {
  if (!validarPasswordAdmin(password)) {
    return { success: false, error: 'Acceso denegado.' };
  }

  try {
    var ss = obtenerSpreadsheetPeña();
    var sheetInst = ss.getSheetByName('Instalaciones App');
    if (!sheetInst || sheetInst.getLastRow() < 2) {
      return {
        success: true,
        totalDispositivos: 0,
        totalInstaladas: 0,
        identificadas: 0,
        instalaciones: []
      };
    }

    var lastRow = sheetInst.getLastRow();
    var rows = sheetInst.getRange(2, 1, lastRow - 1, 7).getValues();
    var lista = [];
    var totalInstaladas = 0;
    var identificadas = 0;

    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      var idDisp = String(r[0] || '').trim();
      if (!idDisp) continue;

      var modo = String(r[3] || 'Navegador Web').trim();
      var dni = String(r[5] || '').trim();
      var nombre = String(r[6] || '').trim();
      if (modo === 'App Instalada (PWA)') totalInstaladas++;
      if (dni || nombre) identificadas++;

      lista.push({
        deviceId: idDisp,
        primeraVisita: String(r[1] || ''),
        ultimoAcceso: String(r[2] || ''),
        modo: modo,
        plataforma: String(r[4] || ''),
        dni: dni,
        nombre: nombre
      });
    }

    return {
      success: true,
      totalDispositivos: lista.length,
      totalInstaladas: totalInstaladas,
      identificadas: identificadas,
      instalaciones: lista
    };
  } catch (err) {
    return { success: false, error: 'Error leyendo instalaciones: ' + err.message };
  }
}


