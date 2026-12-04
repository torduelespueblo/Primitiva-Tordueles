/**
 * ============================================================================
 * PEÑA PRIMITIVA TORDUELES - FORMULARIO DE INSCRIPCIÓN ALTERNATIVO (WHATSAPP)
 * Archivo: FormularioInscripcionAlternativo.gs
 * ============================================================================
 *
 * Módulo independiente para crear un Google Form de inscripción rápida (para
 * socios que no deseen instalar la WebApp) y volcar automáticamente cada
 * nueva alta en la primera fila libre (Columna B) de la pestaña "Usuarios".
 *
 * Estructura objetivo de "Usuarios" (Columnas A a K):
 *   A: Marca temporal (dd/MM/yyyy HH:mm:ss.SSS)
 *   B: Nombre
 *   C: Apellidos
 *   D: DNI (vacío "" por privacidad inicial)
 *   E: Teléfono (9 dígitos normalizados, sin espacios ni prefijo +34)
 *   F: IBAN (vacío "" por privacidad inicial)
 *   G: Estado de Pago ("Pendiente")
 *   H: Ciclo Actual (leído de "Tesorería", o 1 por defecto)
 *   I: Reglamento Aceptado (TRUE)
 *   J: % Participación (fórmula dinámica segura sin #ERROR! ni #DIV/0!)
 *   K: Estado ("Suplente" por defecto)
 */

var FORM_ALT_CONFIG = {
  TITULO_FORM: 'Inscripción - Peña Primitiva Tordueles',
  URL_REGLAMENTO: 'https://torduelespueblo.github.io/Primitiva-Tordueles/',
  HOJA_USUARIOS: 'Usuarios',
  HOJA_TESORERIA: 'Tesorería',
  ZONA_HORARIA: 'Europe/Madrid',
  // Opcional: indica un correo específico de administración. Si se deja vacío,
  // usará automáticamente el correo del propietario de la hoja o del usuario efectivo.
  EMAIL_ADMIN_AVISOS: '',
  PROP_SPREADSHEET_ID: 'FORM_ALT_SPREADSHEET_ID',
  PROP_FORM_URL: 'FORM_ALT_PUBLISHED_URL',
  PROP_FORM_SHORT_URL: 'FORM_ALT_SHORT_URL'
};

/**
 * 1. Crea y configura el Google Form oficial de inscripción alternativo,
 *    lo vincula a la hoja de cálculo activa, oculta la pestaña auxiliar de
 *    respuestas, instala el disparador onFormSubmit y muestra la URL corta.
 *
 * @return {Object} Información y URLs del formulario creado.
 */
function crearYConfigurarFormulario() {
  var ss = formAlt_obtenerSpreadsheet_();
  if (!ss) {
    throw new Error('No se pudo localizar la hoja de cálculo activa.');
  }

  // Guardar referencia del Spreadsheet para ejecuciones desde disparadores
  PropertiesService.getScriptProperties().setProperty(
    FORM_ALT_CONFIG.PROP_SPREADSHEET_ID,
    ss.getId()
  );

  // Crear formulario y establecer descripción con condiciones y enlace al Reglamento
  var form = FormApp.create(FORM_ALT_CONFIG.TITULO_FORM);
  form.setDescription(
    'Formulario oficial de inscripción en la Peña Primitiva Tordueles.\n\n' +
    'CONDICIONES DE PARTICIPACIÓN:\n' +
    '• Cuota: 1 €/semana en bloques de 10 jornadas (10 € por ciclo).\n' +
    '• Requisito de edad: Exclusivo para personas mayores de 18 años.\n' +
    '• Privacidad: Por seguridad, al apuntarte NO se solicita DNI ni IBAN; ' +
    'únicamente se requerirán en caso de cobro de premios superiores a 2.000 €.\n\n' +
    'Consulta o descarga el Reglamento Oficial completo aquí:\n' +
    FORM_ALT_CONFIG.URL_REGLAMENTO
  );

  // Configuración de acceso abierto para facilitar inscripciones desde WhatsApp
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);
  form.setCollectEmail(false);
  form.setShowLinkToRespondAgain(true);

  // Campo 1: Nombre (Texto corto, obligatorio)
  form.addTextItem()
    .setTitle('Nombre')
    .setRequired(true);

  // Campo 2: Apellidos (Texto corto, obligatorio)
  form.addTextItem()
    .setTitle('Apellidos')
    .setRequired(true);

  // Campo 3: Teléfono Móvil (con WhatsApp) con validación de 9 dígitos
  var validacionTelefono = FormApp.createTextValidation()
    .setHelpText('Introduce un número de teléfono móvil válido de 9 dígitos (ejemplo: 612345678).')
    .requireTextMatchesPattern('^(?:(?:\\+|00)34[\\s-]?)?[6789](?:[\\s-]?\\d){8}$')
    .build();

  form.addTextItem()
    .setTitle('Teléfono Móvil (con WhatsApp)')
    .setHelpText('Escribe tu número de 9 dígitos sin espacios ni prefijos innecesarios.')
    .setValidation(validacionTelefono)
    .setRequired(true);

  // Campo 4: Declaración de Conformidad y Mayoría de Edad (Casilla única obligatoria)
  var itemConformidad = form.addCheckboxItem();
  itemConformidad
    .setTitle('Declaración de Conformidad y Mayoría de Edad')
    .setRequired(true)
    .setChoices([
      itemConformidad.createChoice(
        'Soy mayor de 18 años, he leído y acepto íntegramente el Reglamento Oficial de la Peña Primitiva Tordueles'
      )
    ]);

  // Vincular destino a la hoja de cálculo activa
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();

  // Ocultar automáticamente la pestaña auxiliar de respuestas generada por Google Forms
  formAlt_ocultarHojasAuxiliaresForm_(ss);

  // Obtener URL pública y versión corta para compartir por WhatsApp
  var urlPublica = form.getPublishedUrl();
  var urlCorta = urlPublica;
  try {
    urlCorta = form.shortenFormUrl(urlPublica);
  } catch (eShort) {
    urlCorta = urlPublica;
  }

  PropertiesService.getScriptProperties().setProperty(FORM_ALT_CONFIG.PROP_FORM_URL, urlPublica);
  PropertiesService.getScriptProperties().setProperty(FORM_ALT_CONFIG.PROP_FORM_SHORT_URL, urlCorta);

  // Instalar disparador onFormSubmit sin duplicados
  formAlt_instalarDisparador_(ss);

  // Registrar en el log para copiar desde el editor de Apps Script
  Logger.log('Formulario creado correctamente.');
  Logger.log('URL corta para WhatsApp: ' + urlCorta);
  Logger.log('URL completa del formulario: ' + urlPublica);

  // Mostrar alerta visual si se ejecuta desde la interfaz de Google Sheets
  try {
    var ui = SpreadsheetApp.getUi();
    ui.alert(
      'Formulario de Inscripción Creado',
      'Comparte este enlace corto por WhatsApp:\n\n' +
      urlCorta + '\n\n' +
      '(Enlace completo: ' + urlPublica + ')',
      ui.ButtonSet.OK
    );
  } catch (eUi) {
    // Si se ejecuta desde el editor de scripts sin interfaz abierta, queda guardado en Logger
  }

  return {
    success: true,
    formId: form.getId(),
    shortUrl: urlCorta,
    publishedUrl: urlPublica,
    editUrl: form.getEditUrl()
  };
}

/**
 * 2. Disparador instalable onFormSubmit: procesa cada respuesta del Google Form,
 *    normaliza los datos, comprueba duplicados por teléfono y vuelca el alta
 *    en la primera fila libre (según Columna B) de la pestaña "Usuarios".
 *
 * @param {GoogleAppsScript.Events.SheetsOnFormSubmit} e Evento de envío del formulario.
 */
function procesarInscripcionDesdeForm(e) {
  // Bloqueo de concurrencia para evitar colisiones si dos personas envían a la vez
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    var ahora = new Date();
    var marcaTemporalMs = Utilities.formatDate(
      ahora,
      FORM_ALT_CONFIG.ZONA_HORARIA,
      'dd/MM/yyyy HH:mm:ss.SSS'
    );

    var ss = (e && e.range)
      ? e.range.getSheet().getParent()
      : formAlt_obtenerSpreadsheet_();

    if (!ss) {
      throw new Error('No se pudo abrir la hoja de cálculo de la Peña.');
    }

    // Mantener oculta la hoja auxiliar de respuestas del formulario
    if (e && e.range) {
      var hojaOrigen = e.range.getSheet();
      if (hojaOrigen && hojaOrigen.getName() !== FORM_ALT_CONFIG.HOJA_USUARIOS && !hojaOrigen.isSheetHidden()) {
        try {
          hojaOrigen.hideSheet();
        } catch (eHide) {}
      }
    }

    var sheetUsuarios = ss.getSheetByName(FORM_ALT_CONFIG.HOJA_USUARIOS);
    if (!sheetUsuarios) {
      throw new Error('No existe la pestaña "' + FORM_ALT_CONFIG.HOJA_USUARIOS + '".');
    }

    // Extraer y limpiar Nombre, Apellidos y Teléfono
    var datos = formAlt_extraerDatosRespuesta_(e);
    var nombre = datos.nombre;
    var apellidos = datos.apellidos;
    var telefonoLimpio = formAlt_normalizarTelefono_(datos.telefono);

    if (!nombre || !apellidos || !telefonoLimpio) {
      Logger.log('Inscripción incompleta ignorada: ' + JSON.stringify(datos));
      return;
    }

    // Comprobar si el teléfono ya existe en la columna E de "Usuarios"
    var filaDuplicada = formAlt_buscarTelefonoEnUsuarios_(sheetUsuarios, telefonoLimpio);
    if (filaDuplicada !== -1) {
      Logger.log(
        'Inscripción duplicada detectada (Teléfono: ' + telefonoLimpio +
        ' ya registrado en fila ' + filaDuplicada + '). Registro ignorado.'
      );
      formAlt_avisarAdminDuplicado_(ss, {
        nombre: nombre,
        apellidos: apellidos,
        telefono: telefonoLimpio,
        filaExistente: filaDuplicada,
        fechaIntento: marcaTemporalMs
      });
      return;
    }

    // Buscar la primera fila vacía en la Columna B (a partir de la fila 2)
    var filaDestino = formAlt_obtenerPrimeraFilaLibreColB_(sheetUsuarios);
    var cicloActual = formAlt_obtenerCicloActivoTesoreria_(ss);

    // Escribir columnas A a K con formatos explícitos
    sheetUsuarios.getRange(filaDestino, 1).setNumberFormat('@').setValue(marcaTemporalMs); // A: Marca temporal
    sheetUsuarios.getRange(filaDestino, 2).setValue(nombre);                                // B: Nombre
    sheetUsuarios.getRange(filaDestino, 3).setValue(apellidos);                             // C: Apellidos
    sheetUsuarios.getRange(filaDestino, 4).setNumberFormat('@').setValue('');               // D: DNI (vacío)
    sheetUsuarios.getRange(filaDestino, 5).setNumberFormat('@').setValue(telefonoLimpio);   // E: Teléfono
    sheetUsuarios.getRange(filaDestino, 6).setNumberFormat('@').setValue('');               // F: IBAN (vacío)
    sheetUsuarios.getRange(filaDestino, 7).setValue('Pendiente');                           // G: Estado de Pago
    sheetUsuarios.getRange(filaDestino, 8).setValue(cicloActual);                           // H: Ciclo Actual
    sheetUsuarios.getRange(filaDestino, 9).setValue(true);                                  // I: Reglamento Aceptado

    // J: % Participación con fórmula dinámica sin #ERROR! ni #DIV/0!
    var celdaParticipacion = sheetUsuarios.getRange(filaDestino, 10);
    celdaParticipacion
      .setFormula('=IF(K' + filaDestino + '="Titular", IFERROR(1/COUNTIF($K$2:$K, "Titular"), 0), 0)')
      .setNumberFormat('0.00%');

    // K: Estado forzado a "Suplente"
    sheetUsuarios.getRange(filaDestino, 11).setValue('Suplente');

    SpreadsheetApp.flush();
    Logger.log(
      'Nueva inscripción registrada en Usuarios (fila ' + filaDestino + '): ' +
      nombre + ' ' + apellidos + ' | Tel: ' + telefonoLimpio + ' | ' + marcaTemporalMs
    );
  } catch (err) {
    Logger.log('Error en procesarInscripcionDesdeForm: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// FUNCIONES AUXILIARES INTERNAS (AISLADAS PARA EVITAR COLISIONES DE NOMBRES)
// ============================================================================

/**
 * Obtiene la hoja de cálculo activa o la guardada en ScriptProperties.
 */
function formAlt_obtenerSpreadsheet_() {
  try {
    var ssActivo = SpreadsheetApp.getActiveSpreadsheet();
    if (ssActivo) return ssActivo;
  } catch (e) {}

  var savedId = PropertiesService.getScriptProperties().getProperty(FORM_ALT_CONFIG.PROP_SPREADSHEET_ID);
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (eOpen) {}
  }
  return null;
}

/**
 * Instala el disparador onFormSubmit para procesarInscripcionDesdeForm,
 * eliminando previamente cualquier duplicado existente de este manejador.
 */
function formAlt_instalarDisparador_(ss) {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'procesarInscripcionDesdeForm') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('procesarInscripcionDesdeForm')
    .forSpreadsheet(ss)
    .onFormSubmit()
    .create();
}

/**
 * Oculta cualquier pestaña de respuestas vinculada a un Google Form distinta de "Usuarios".
 */
function formAlt_ocultarHojasAuxiliaresForm_(ss) {
  var hojas = ss.getSheets();
  for (var i = 0; i < hojas.length; i++) {
    var hoja = hojas[i];
    if (hoja.getFormUrl() && hoja.getName() !== FORM_ALT_CONFIG.HOJA_USUARIOS) {
      try {
        hoja.hideSheet();
      } catch (eHide) {}
    }
  }
}

/**
 * Extrae Nombre, Apellidos y Teléfono desde e.namedValues o, como respaldo, desde la fila insertada.
 */
function formAlt_extraerDatosRespuesta_(e) {
  var nombre = '';
  var apellidos = '';
  var telefono = '';

  if (e && e.namedValues) {
    var keys = Object.keys(e.namedValues);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var kLower = k.toLowerCase();
      var val = e.namedValues[k] && e.namedValues[k][0] ? String(e.namedValues[k][0]).trim() : '';
      if (!val) continue;

      if (kLower === 'nombre') {
        nombre = val;
      } else if (kLower === 'apellidos') {
        apellidos = val;
      } else if (kLower.indexOf('teléfono') !== -1 || kLower.indexOf('telefono') !== -1) {
        telefono = val;
      }
    }
  }

  // Respaldo por posición si faltase algún campo en namedValues
  if ((!nombre || !apellidos || !telefono) && e && e.range) {
    var sheetOrigen = e.range.getSheet();
    var rowIdx = e.range.getRow();
    var numCols = sheetOrigen.getLastColumn();
    if (numCols >= 4) {
      var fila = sheetOrigen.getRange(rowIdx, 1, 1, numCols).getValues()[0];
      if (!nombre) nombre = String(fila[1] || '').trim();
      if (!apellidos) apellidos = String(fila[2] || '').trim();
      if (!telefono) telefono = String(fila[3] || '').trim();
    }
  }

  return {
    nombre: nombre,
    apellidos: apellidos,
    telefono: telefono
  };
}

/**
 * Normaliza un número de teléfono español a 9 dígitos limpios (sin espacios, guiones ni +34 / 0034).
 */
function formAlt_normalizarTelefono_(rawTel) {
  var digitos = String(rawTel || '').replace(/\D/g, '');
  if (!digitos) return '';

  if (digitos.indexOf('0034') === 0 && digitos.length >= 13) {
    digitos = digitos.slice(4);
  } else if (digitos.indexOf('34') === 0 && digitos.length >= 11) {
    digitos = digitos.slice(2);
  }

  if (digitos.length > 9) {
    digitos = digitos.slice(-9);
  }

  return digitos;
}

/**
 * Busca si un teléfono normalizado ya está registrado en la Columna E de "Usuarios".
 * Devuelve el número de fila si existe, o -1 si no existe.
 */
function formAlt_buscarTelefonoEnUsuarios_(sheetUsuarios, telefonoNormalizado) {
  var lastRow = sheetUsuarios.getLastRow();
  if (lastRow < 2) return -1;

  // Leer columnas B (Nombre) y E (Teléfono)
  var filas = sheetUsuarios.getRange(2, 2, lastRow - 1, 4).getValues();
  for (var i = 0; i < filas.length; i++) {
    var nombreFila = String(filas[i][0] || '').trim();
    var telFila = formAlt_normalizarTelefono_(filas[i][3]);
    if (nombreFila && telFila && telFila === telefonoNormalizado) {
      return i + 2;
    }
  }
  return -1;
}

/**
 * Localiza la primera fila donde la Columna B ("Nombre") está vacía, a partir de la fila 2.
 */
function formAlt_obtenerPrimeraFilaLibreColB_(sheetUsuarios) {
  var lastRow = sheetUsuarios.getLastRow();
  if (lastRow < 2) return 2;

  var valoresColB = sheetUsuarios.getRange(2, 2, lastRow - 1, 1).getValues();
  for (var i = 0; i < valoresColB.length; i++) {
    if (String(valoresColB[i][0] || '').trim() === '') {
      return i + 2;
    }
  }
  return lastRow + 1;
}

/**
 * Lee el número de ciclo activo desde la pestaña "Tesorería" (o devuelve 1 por defecto).
 */
function formAlt_obtenerCicloActivoTesoreria_(ss) {
  try {
    var sheetTesoreria = ss.getSheetByName(FORM_ALT_CONFIG.HOJA_TESORERIA);
    if (!sheetTesoreria || sheetTesoreria.getLastRow() < 2) {
      return 1;
    }

    // En Tesorería: B2 suele contener "Ciclo X" y A2 el ID numérico del ciclo
    var valCicloB2 = String(sheetTesoreria.getRange('B2').getValue() || '').trim();
    var matchB2 = valCicloB2.match(/\d+/);
    if (matchB2) {
      var numB2 = parseInt(matchB2[0], 10);
      if (!isNaN(numB2) && numB2 > 0) return numB2;
    }

    var valIdA2 = parseInt(sheetTesoreria.getRange('A2').getValue(), 10);
    if (!isNaN(valIdA2) && valIdA2 > 0) return valIdA2;
  } catch (e) {}

  return 1;
}

/**
 * Envía un aviso por correo al administrador cuando se detecta una inscripción duplicada.
 */
function formAlt_avisarAdminDuplicado_(ss, info) {
  try {
    var emailDestino = FORM_ALT_CONFIG.EMAIL_ADMIN_AVISOS;
    if (!emailDestino) {
      try {
        emailDestino = Session.getEffectiveUser().getEmail();
      } catch (eUser) {}
    }
    if (!emailDestino && ss) {
      try {
        var owner = ss.getOwner();
        if (owner) emailDestino = owner.getEmail();
      } catch (eOwner) {}
    }

    if (!emailDestino) return;

    var asunto = '[Peña Primitiva Tordueles] Intento de inscripción duplicada detectado';
    var cuerpo =
      'Se ha bloqueado automáticamente una inscripción duplicada recibida desde el Google Form.\n\n' +
      '• Nombre completo: ' + info.nombre + ' ' + info.apellidos + '\n' +
      '• Teléfono normalizado: ' + info.telefono + '\n' +
      '• Fecha del intento: ' + info.fechaIntento + '\n' +
      '• Motivo: Este teléfono ya consta en la fila ' + info.filaExistente + ' de la pestaña "Usuarios".\n\n' +
      'No se ha modificado ni sobrescrito la ficha existente.';

    MailApp.sendEmail(emailDestino, asunto, cuerpo);
  } catch (eMail) {
    Logger.log('No se pudo enviar el aviso de duplicado al administrador: ' + eMail.message);
  }
}
