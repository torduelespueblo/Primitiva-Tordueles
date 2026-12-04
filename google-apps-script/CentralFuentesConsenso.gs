/**
 * ============================================================================
 * PEÑA PRIMITIVA TORDUELES - CENTRAL AVANZADA DE FUENTES Y CONSENSO NOCTURNO
 * Módulo de Ampliación de Resultados (SELAE + JuegosONCE)
 * ============================================================================
 */

/**
 * Catálogo de configuraciones y fuentes priorizadas por cada juego.
 */
function obtenerPoolFuentesPorJuego(gameId, fechaReferencia) {
  var fecha = fechaReferencia || new Date();
  var ymd = Utilities.formatDate(fecha, PROYECTO_CONFIG.TIMEZONE, 'yyyyMMdd');

  var pools = {
    'LAPR': [
      { id: 'SELAE_JSON', fn: function() { return consultarSELAEJson('LAPR', fecha); } },
      { id: 'PRENSA_EL_PAIS', fn: function() { return consultarPrensaElPais('primitiva', fecha, 1, 49, 6); } },
      { id: 'RTVE_WEB', fn: function() { return consultarFuenteRTVE(fecha); } }
    ],
    'BONO': [
      { id: 'SELAE_JSON', fn: function() { return consultarSELAEJson('BONO', fecha); } },
      { id: 'PRENSA_EL_PAIS', fn: function() { return consultarPrensaElPais('bonoloto', fecha, 1, 49, 6); } }
    ],
    'EMIL': [
      { id: 'SELAE_JSON', fn: function() { return consultarSELAEJson('EMIL', fecha); } },
      { id: 'PRENSA_EL_PAIS', fn: function() { return consultarPrensaElPais('euromillones', fecha, 1, 50, 5); } }
    ],
    'ELGR': [
      { id: 'SELAE_JSON', fn: function() { return consultarSELAEJson('ELGR', fecha); } },
      { id: 'PRENSA_EL_PAIS', fn: function() { return consultarPrensaElPais('el-gordo-primitiva', fecha, 1, 54, 5); } }
    ],
    'ONCE': [
      { id: 'JUEGOS_ONCE_EN_VIVO', fn: function() {
          var res = consultarJuegosONCEEnVivo(fecha);
          return res && res.cupon ? {
            fuente: 'JuegosONCE Oficial',
            fecha: Utilities.formatDate(fecha, PROYECTO_CONFIG.TIMEZONE, 'dd/MM/yyyy'),
            titulo: res.cupon.titulo,
            numero: res.cupon.numero,
            serie: res.cupon.serie
          } : null;
        }
      }
    ],
    'EUROPACKPOT': [
      { id: 'JUEGOS_ONCE_EUROJACKPOT', fn: function() {
          var res = consultarJuegosONCEEnVivo(fecha);
          return res && res.eurojackpot ? {
            fuente: 'Eurojackpot ONCE',
            fecha: Utilities.formatDate(fecha, PROYECTO_CONFIG.TIMEZONE, 'dd/MM/yyyy'),
            combinacion: res.eurojackpot.combinacion,
            soles: res.eurojackpot.soles
          } : null;
        }
      }
    ],
    'SUPERONCE': [
      { id: 'JUEGOS_ONCE_SUPERONCE', fn: function() {
          var res = consultarJuegosONCEEnVivo(fecha);
          return res && res.superOnce ? {
            fuente: 'Super Once ONCE',
            fecha: Utilities.formatDate(fecha, PROYECTO_CONFIG.TIMEZONE, 'dd/MM/yyyy'),
            combinacion: res.superOnce
          } : null;
        }
      }
    ]
  };

  return pools[gameId] || [];
}

/**
 * Validador matemático y de rangos estricto para cualquier tipo de sorteo.
 */
function validarReglasSorteoMatematicasAvanzado(gameId, res) {
  if (!res) return { valido: false, error: 'Objeto de resultado vacío.' };

  if (gameId === 'LAPR' || gameId === 'BONO') {
    if (!res.combinacion || !Array.isArray(res.combinacion) || res.combinacion.length !== 6) {
      return { valido: false, error: 'Se requieren exactamente 6 números principales.' };
    }
    var unicos = [];
    for (var i = 0; i < res.combinacion.length; i++) {
      var n = parseInt(res.combinacion[i], 10);
      if (isNaN(n) || n < 1 || n > 49 || unicos.indexOf(n) !== -1) {
        return { valido: false, error: 'Número principal fuera de rango [1-49] o duplicado: ' + n };
      }
      unicos.push(n);
    }
    var comp = parseInt(res.complementario, 10);
    if (isNaN(comp) || comp < 1 || comp > 49 || unicos.indexOf(comp) !== -1) {
      return { valido: false, error: 'Complementario inválido: ' + res.complementario };
    }
    var reint = parseInt(res.reintegro, 10);
    if (isNaN(reint) || reint < 0 || reint > 9) {
      return { valido: false, error: 'Reintegro fuera de rango [0-9]: ' + res.reintegro };
    }
    return { valido: true };
  }

  if (gameId === 'EMIL') {
    if (!res.combinacion || res.combinacion.length !== 5 || !res.estrellas || res.estrellas.length !== 2) {
      return { valido: false, error: 'Euromillones requiere 5 números [1-50] y 2 estrellas [1-12].' };
    }
    return { valido: true };
  }

  if (gameId === 'ELGR') {
    if (!res.combinacion || res.combinacion.length !== 5 || res.clave === undefined || res.clave === null) {
      return { valido: false, error: 'El Gordo requiere 5 números [1-54] y 1 clave [0-9].' };
    }
    return { valido: true };
  }

  if (gameId === 'ONCE') {
    if (!res.numero || String(res.numero).length !== 5) {
      return { valido: false, error: 'Cupón ONCE requiere número de 5 dígitos.' };
    }
    return { valido: true };
  }

  return { valido: true };
}

/**
 * Motor central de consenso cruzado para cualquier juego, con reintentos nocturnos,
 * bloqueo automático ante discrepancias y notificación al Administrador.
 */
function ejecutarConsensoNocturnoAvanzado(gameId, fechaOpcional) {
  var game = gameId || 'LAPR';
  var fecha = fechaOpcional || new Date();
  var pool = obtenerPoolFuentesPorJuego(game, fecha);

  if (pool.length === 0) {
    return { consenso: false, bloqueado: true, mensaje: 'No hay fuentes configuradas para el juego ' + game };
  }

  var maxIntentos = 2;
  var esperaMs = 4000;
  var candidatosValidos = [];
  var diagnostico = {};

  for (var intento = 1; intento <= maxIntentos; intento++) {
    candidatosValidos = [];
    diagnostico = {};

    for (var p = 0; p < pool.length; p++) {
      var fuenteObj = pool[p];
      try {
        var resFuente = fuenteObj.fn();
        if (resFuente) {
          var validacion = validarReglasSorteoMatematicasAvanzado(game, resFuente);
          if (validacion.valido) {
            candidatosValidos.push(resFuente);
            diagnostico[fuenteObj.id] = 'OK (Válido)';
          } else {
            diagnostico[fuenteObj.id] = 'Fallo validación: ' + validacion.error;
          }
        } else {
          diagnostico[fuenteObj.id] = 'Sin datos o no publicado todavía.';
        }
      } catch (errFuente) {
        diagnostico[fuenteObj.id] = 'Excepción: ' + errFuente.message;
      }
    }

    // Si hay 1 sola fuente en el pool (ej. ONCE oficial) o 2+ fuentes para SELAE
    var requerido = pool.length === 1 ? 1 : 2;
    if (candidatosValidos.length >= requerido) {
      break;
    }

    if (intento < maxIntentos) {
      Utilities.sleep(esperaMs);
    }
  }

  var requeridoFinal = pool.length === 1 ? 1 : 2;
  if (candidatosValidos.length < requeridoFinal) {
    enviarAlertaConsensoAdmin(false, null, {
      motivo: 'Fuentes válidas insuficientes (' + candidatosValidos.length + '/' + requeridoFinal + ') para ' + game,
      detalle: 'Reintentos nocturnos agotados sin alcanzar el mínimo requerido.',
      diagnostico: diagnostico
    });
    return {
      consenso: false,
      bloqueado: true,
      mensaje: 'Consenso en espera. Faltan fuentes confirmadas para ' + game,
      diagnostico: diagnostico
    };
  }

  // Si son varias fuentes, comparar coherencia
  if (candidatosValidos.length >= 2) {
    var c1 = candidatosValidos[0];
    var c2 = candidatosValidos[1];
    var comparacion = compararResultadosConsenso(c1, c2);
    if (!comparacion.coincide100) {
      enviarAlertaConsensoAdmin(false, null, {
        motivo: 'Discrepancia matemática detectada entre fuentes independientes para ' + game,
        detalle: comparacion.discrepancias.join(', '),
        diagnostico: diagnostico,
        fuenteA: c1,
        fuenteB: c2
      });
      return {
        consenso: false,
        bloqueado: true,
        mensaje: 'Discrepancia detectada entre fuentes. Publicación automática bloqueada.',
        discrepancias: comparacion.discrepancias,
        diagnostico: diagnostico
      };
    }
  }

  var datosOficiales = candidatosValidos[0];
  enviarAlertaConsensoAdmin(true, datosOficiales, null, diagnostico);
  return {
    consenso: true,
    bloqueado: false,
    datos: datosOficiales,
    diagnostico: diagnostico
  };
}
