/**
 * printer-escpos.js — NexFatura v1.16+
 *
 * Impressão em impressoras térmicas ESC/POS via Bluetooth usando um plugin
 * Cordova dedicado (ex.: cordova-plugin-bluetooth-printer / TruewindIT).
 *
 * Este módulo é uma ALTERNATIVA ao transporte bluetooth-serial já existente
 * em printer.js. Ele é útil quando a impressora térmica expõe comandos ESC/POS
 * diretos e não apenas um socket SPP genérico.
 *
 * Integra-se com o PrintQueue existente para serializar trabalhos de impressão.
 *
 * APIs esperadas (plugin Cordova global):
 *   window.BTPrinter.list(success, error)
 *   window.BTPrinter.connect(name, success, error)
 *   window.BTPrinter.printText(text, success, error)
 *   window.BTPrinter.printPOSCommand(command, success, error)  // ex.: "0C" = corte
 *   window.BTPrinter.printQRCode(data, align, model, size, eclevel, success, error)
 *   window.BTPrinter.printBarcode(system, data, align, position, font, height, success, error)
 *
 * Uso:
 *   EscposPrinter.configure({ enabled: true })
 *   await EscposPrinter.print(printer, textoEscPos)
 *
 * Todo o fluxo passa pelo PrintQueue para evitar entrelaçamento de bytes.
 */

(function (window) {
  'use strict';

  var EscposPrinter = {};
  var _config = {
    enabled: false,
  };

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------
  function nowIso() {
    return new Date().toISOString();
  }

  function toast(msg, type) {
    if (window.App && typeof window.App.toast === 'function')
      window.App.toast(msg, type);
  }

  function t(key, fallback) {
    if (window.App && typeof window.App.t === 'function') {
      var v = window.App.t(key);
      if (v && v !== key) return v;
    }
    return fallback || key;
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  // -----------------------------------------------------------------------
  // Configuração
  // -----------------------------------------------------------------------
  EscposPrinter.configure = function (opts) {
    opts = opts || {};
    if (opts.enabled != null) _config.enabled = Boolean(opts.enabled);
    return _config;
  };

  EscposPrinter.loadConfig = function () {
    if (!window.db || !window.db.settings) return Promise.resolve(_config);
    return window.db.settings
      .get(1)
      .then(function (s) {
        if (!s) return _config;
        _config.enabled = s.escposEnabled || false;
        return _config;
      })
      .catch(function () {
        return _config;
      });
  };

  EscposPrinter.isAvailable = function () {
    return Boolean(window.BTPrinter && typeof window.BTPrinter.printText === 'function');
  };

  // -----------------------------------------------------------------------
  // Listar impressoras Bluetooth emparelhadas
  // -----------------------------------------------------------------------
  EscposPrinter.list = function () {
    if (!EscposPrinter.isAvailable()) {
      return Promise.reject(new Error('Plugin de impressora térmica não disponível.'));
    }
    return new Promise(function (resolve, reject) {
      window.BTPrinter.list(
        function (devices) {
          var lista = (devices || []).map(function (d) {
            return {
              name: d.name || d.address || 'Impressora',
              identifier: d.address || d.name,
              transport: 'escpos-bluetooth',
              paired: true,
            };
          });
          resolve(lista);
        },
        function (err) {
          reject(new Error('Falha ao listar impressoras: ' + (err && err.message || err)));
        }
      );
    });
  };

  // -----------------------------------------------------------------------
  // Imprimir texto ESC/POS direto
  // -----------------------------------------------------------------------
  /**
   * Envia texto bruto (com comandos ESC/POS embutidos, se desejado) para a
   * impressora térmica via plugin Cordova.
   * @param {string} printerName nome/endereço da impressora
   * @param {string} texto texto ESC/POS (pode incluir comandos ESC/POS)
   * @returns {Promise<void>}
   */
  EscposPrinter.printText = function (printerName, texto) {
    if (!EscposPrinter.isAvailable()) {
      return Promise.reject(new Error('Plugin de impressora térmica não disponível.'));
    }
    if (!_config.enabled) {
      return Promise.reject(new Error('Impressora ESC/POS desabilitada nas definições.'));
    }

    return new Promise(function (resolve, reject) {
      window.BTPrinter.connect(
        printerName,
        function () {
          // Conectado — imprime o texto
          window.BTPrinter.printText(
            texto,
            function () {
              resolve();
            },
            function (err) {
              reject(new Error('Falha ao enviar dados para a impressora: ' + (err && err.message || err)));
            }
          );
        },
        function (err) {
          reject(new Error('Não foi possível ligar à impressora: ' + (err && err.message || err)));
        }
      );
    });
  };

  // -----------------------------------------------------------------------
  // Imprimir recibo construído com ESC/POS (integra com PrintQueue)
  // -----------------------------------------------------------------------
  /**
   * Imprime um recibo de texto passando pelo PrintQueue (serialização).
   * O texto deve já conter comandos ESC/POS se forem desejados (ex.: negrito,
   * alinhamento, corte de papel).
   * @param {object} printer { name, identifier, transport }
   * @param {string} texto texto ESC/POS pronto
   * @returns {Promise<void>}
   */
  EscposPrinter.print = function (printer, texto) {
    if (!printer) {
      return Promise.reject(new Error('Impressora não informada.'));
    }

    var enqueue = window.PrintQueue && window.PrintQueue.enqueue;
    if (!enqueue) {
      // Sem PrintQueue — imprime diretamente (compatibilidade)
      return EscposPrinter.printText(printer.identifier || printer.name, texto);
    }

    return enqueue(function () {
      return EscposPrinter.printText(printer.identifier || printer.name, texto).catch(function (err) {
        var msg = String((err && err.message) || err);
        // Não repetir erros que exigem ação do utilizador
        if (
          msg.includes('não disponível') ||
          msg.includes('desabilitada') ||
          msg.includes('Não foi possível ligar')
        ) {
          throw err;
        }
        // Retry com nova ligação para falhas transitórias
        return delay(600).then(function () {
          return EscposPrinter.printText(printer.identifier || printer.name, texto);
        });
      });
    });
  };

  // -----------------------------------------------------------------------
  // Comandos ESC/POS úteis (helper para construir recibos)
  // -----------------------------------------------------------------------
  /** Inicializa a impressora (ESC @) */
  EscposPrinter.cmdInit = function () {
    return String.fromCharCode(0x1b, 0x40);
  };
  /** Negrito ligado (ESC E 1) */
  EscposPrinter.cmdBoldOn = function () {
    return String.fromCharCode(0x1b, 0x45, 0x01);
  };
  /** Negrito desligado (ESC E 0) */
  EscposPrinter.cmdBoldOff = function () {
    return String.fromCharCode(0x1b, 0x45, 0x00);
  };
  /** Alinhar centro (ESC a 1) */
  EscposPrinter.cmdCenter = function () {
    return String.fromCharCode(0x1b, 0x61, 0x01);
  };
  /** Alinhar esquerda (ESC a 0) */
  EscposPrinter.cmdLeft = function () {
    return String.fromCharCode(0x1b, 0x61, 0x00);
  };
  /** Alinhar direita (ESC a 2) */
  EscposPrinter.cmdRight = function () {
    return String.fromCharCode(0x1b, 0x61, 0x02);
  };
  /** Corte parcial de papel (GS V 66 0) */
  EscposPrinter.cmdCut = function () {
    return String.fromCharCode(0x1d, 0x56, 0x42, 0x00);
  };
  /** Alimentar n linhas */
  EscposPrinter.cmdFeed = function (n) {
    return String.fromCharCode(0x1b, 0x64, n);
  };

  // -----------------------------------------------------------------------
  // Construir recibo ESC/POS simples (texto + corte)
  // -----------------------------------------------------------------------
  /**
   * Constrói uma string ESC/POS completa para um recibo de texto simples.
   * @param {string[]} linhas array de linhas de texto
   * @param {object} opts { logoCentered, cut }
   * @returns {string} string pronta para enviar via printText
   */
  EscposPrinter.buildReceipt = function (linhas, opts) {
    opts = opts || {};
    var partes = [];
    partes.push(EscposPrinter.cmdInit()); // inicializar
    if (opts.logoCentered !== false) {
      partes.push(EscposPrinter.cmdCenter());
    }
    linhas.forEach(function (linha) {
      partes.push(linha);
      partes.push('\n');
    });
    partes.push(EscposPrinter.cmdFeed(3)); // alimentar 3 linhas
    if (opts.cut !== false) {
      partes.push(EscposPrinter.cmdCut());
    }
    return partes.join('');
  };

  // Export global
  window.EscposPrinter = EscposPrinter;
})(window);
