/**
 * printer.js — Mini-PDV Offline
 * Camada de abstração para impressoras térmicas ESC/POS ligadas por
 * Bluetooth ou USB. Deteta automaticamente as APIs disponíveis no
 * dispositivo/WebView e escolhe o melhor caminho de ligação:
 *
 *  Bluetooth clássico (SPP) → plugin Cordova `cordova-plugin-bluetooth-serial`
 *                              (window.bluetoothSerial) — recomendado, é o
 *                              protocolo usado pela maioria das impressoras
 *                              térmicas económicas de 58mm/80mm.
 *  Bluetooth de baixa energia → Web Bluetooth API (navigator.bluetooth),
 *                              funciona em WebViews Chromium recentes, mas só
 *                              cobre impressoras BLE (menos comuns).
 *  USB                       → WebUSB API (navigator.usb).
 *
 * Se nenhuma API estiver disponível, é sempre oferecida uma alternativa de
 * "Impressão do sistema" (window.print) para que a funcionalidade nunca
 * fique completamente bloqueada em ambientes de desenvolvimento/teste.
 */
(function (window) {
  'use strict';

  var Printer = {};

  // UUIDs típicos usados por muitas impressoras térmicas BLE genéricas
  // (ex.: módulos "GOOJPRT"/"Zjiang"). Podem não servir para todos os
  // modelos — em caso de falha, sugerimos usar Bluetooth clássico (SPP)
  // através do plugin Cordova em vez de Web Bluetooth.
  var BLE_PRINTER_SERVICE = '000018f0-0000-1000-8000-00805f9b34fb';
  var BLE_PRINTER_WRITE_CHAR = '00002af1-0000-1000-8000-00805f9b34fb';

  // Largura de impressão em pontos (dots), a 203dpi, para as duas larguras
  // de papel térmico mais comuns em Angola. Usado para o raster do
  // logótipo (imagem) — o texto usa colunas monospace, ver Printer.columnsForPaperWidth.
  var PAPER_WIDTH_PX = { '58': 384, '80': 576 };

  /** Devolve a largura útil de impressão em pontos para uma dada largura de papel ('58' ou '80'). */
  Printer.pxForPaperWidth = function (paperWidth) {
    return PAPER_WIDTH_PX[paperWidth] || PAPER_WIDTH_PX['58'];
  };

  /** Devolve o número de colunas de texto monospace para uma dada largura de papel. */
  Printer.columnsForPaperWidth = function (paperWidth) {
    return paperWidth === '80' ? 48 : 32;
  };

  // -----------------------------------------------------------------------
  // Capacidades do dispositivo
  // -----------------------------------------------------------------------
  Printer.capabilities = function () {
    return {
      bluetoothSerial: !!window.bluetoothSerial, // cordova-plugin-bluetooth-serial
      webBluetooth: !!(navigator.bluetooth),
      webUsb: !!(navigator.usb),
      systemPrint: true // window.print() está sempre disponível como último recurso
    };
  };

  // -----------------------------------------------------------------------
  // Descoberta de dispositivos
  // -----------------------------------------------------------------------

  /** Lista dispositivos Bluetooth. Prefere o plugin Cordova (SPP clássico). */
  Printer.scanBluetooth = function () {
    if (window.bluetoothSerial) {
      return new Promise(function (resolve, reject) {
        window.bluetoothSerial.list(function (devices) {
          resolve((devices || []).map(function (d) {
            return { name: d.name || d.address, identifier: d.address, transport: 'bluetoothSerial' };
          }));
        }, function (err) { reject(new Error(err || 'Falha ao listar dispositivos Bluetooth emparelhados.')); });
      });
    }
    if (navigator.bluetooth) {
      return navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [BLE_PRINTER_SERVICE]
      }).then(function (device) {
        return [{ name: device.name || 'Dispositivo Bluetooth', identifier: device.id, transport: 'webBluetooth', _device: device }];
      });
    }
    return Promise.reject(new Error('NO_BLUETOOTH_API'));
  };

  /** Lista/seleciona um dispositivo USB via WebUSB. */
  Printer.scanUsb = function () {
    if (!navigator.usb) return Promise.reject(new Error('NO_USB_API'));
    return navigator.usb.requestDevice({ filters: [] }).then(function (device) {
      return [{
        name: device.productName || ('USB ' + device.vendorId.toString(16) + ':' + device.productId.toString(16)),
        identifier: device.vendorId + ':' + device.productId,
        transport: 'webUsb',
        _device: device
      }];
    });
  };

  // -----------------------------------------------------------------------
  // Construção de comandos ESC/POS
  // -----------------------------------------------------------------------
  var ESC = 0x1B, GS = 0x1D, LF = 0x0A;

  function concatBytes(arrays) {
    var total = arrays.reduce(function (sum, a) { return sum + a.length; }, 0);
    var out = new Uint8Array(total);
    var offset = 0;
    arrays.forEach(function (a) { out.set(a, offset); offset += a.length; });
    return out;
  }

  function textToBytes(text) {
    // A maioria das impressoras térmicas económicas usa uma página de
    // código de 8 bits (CP437/850) em vez de UTF-8. Fazemos uma conversão
    // simples para Latin-1, que cobre corretamente os acentos do português.
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      bytes.push(code <= 0xFF ? code : 0x3F); // '?' para caracteres fora do intervalo
    }
    return new Uint8Array(bytes);
  }

  /** Converte uma imagem (dataURL) num bitmap ESC/POS raster (comando GS v 0). */
  function imageToEscPosRaster(dataUrl, targetWidthPx) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        try {
          var scale = targetWidthPx / img.width;
          var w = targetWidthPx;
          var h = Math.round(img.height * scale);
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var imageData = ctx.getImageData(0, 0, w, h).data;

          var widthBytes = Math.ceil(w / 8);
          var raster = new Uint8Array(widthBytes * h);
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var idx = (y * w + x) * 4;
              var lum = 0.299 * imageData[idx] + 0.587 * imageData[idx + 1] + 0.114 * imageData[idx + 2];
              var isBlack = lum < 150;
              if (isBlack) {
                var byteIndex = y * widthBytes + (x >> 3);
                raster[byteIndex] |= (0x80 >> (x % 8));
              }
            }
          }

          var header = new Uint8Array([
            GS, 0x76, 0x30, 0x00,
            widthBytes & 0xFF, (widthBytes >> 8) & 0xFF,
            h & 0xFF, (h >> 8) & 0xFF
          ]);
          resolve(concatBytes([header, raster]));
        } catch (err) { reject(err); }
      };
      img.onerror = function () { reject(new Error('Falha ao carregar o logótipo.')); };
      img.src = dataUrl;
    });
  }

  /**
   * Constrói os bytes ESC/POS completos para um recibo de texto, com
   * logótipo opcional no cabeçalho.
   * @param {string} text texto do recibo (linhas separadas por \n)
   * @param {object} opts { logoDataUrl, paperWidthPx }
   */
  Printer.buildReceiptBytes = function (text, opts) {
    opts = opts || {};
    var parts = [new Uint8Array([ESC, 0x40])]; // ESC @  → inicializar

    var chain = Promise.resolve();
    if (opts.logoDataUrl) {
      var rasterWidthPx = opts.paperWidthPx || Printer.pxForPaperWidth(opts.paperWidth || '58');
      chain = chain.then(function () {
        return imageToEscPosRaster(opts.logoDataUrl, rasterWidthPx).then(function (raster) {
          parts.push(new Uint8Array([ESC, 0x61, 0x01])); // centrar
          parts.push(raster);
          parts.push(new Uint8Array([LF]));
          parts.push(new Uint8Array([ESC, 0x61, 0x00])); // alinhar à esquerda
        }).catch(function () { /* logótipo falhou a converter — ignora e segue sem ele */ });
      });
    }

    return chain.then(function () {
      parts.push(textToBytes(text));
      parts.push(new Uint8Array([LF, LF, LF]));
      parts.push(new Uint8Array([GS, 0x56, 0x42, 0x00])); // corte parcial de papel
      return concatBytes(parts);
    });
  };

  // -----------------------------------------------------------------------
  // Ligação e impressão
  // -----------------------------------------------------------------------

  /** Liga a uma impressora previamente guardada (registo da tabela `printers`). */
  Printer.connect = function (printer) {
    if (printer.type === 'bluetooth') {
      if (window.bluetoothSerial) {
        return new Promise(function (resolve, reject) {
          window.bluetoothSerial.connect(printer.identifier, function () {
            resolve({ transport: 'bluetoothSerial', printer: printer });
          }, function (err) { reject(new Error('Não foi possível ligar via Bluetooth: ' + err)); });
        });
      }
      if (navigator.bluetooth) {
        return navigator.bluetooth.getDevices().then(function (devices) {
          var device = devices.find(function (d) { return d.id === printer.identifier; });
          if (!device) throw new Error('Dispositivo Bluetooth não encontrado. Volte a emparelhar em Definições.');
          return device.gatt.connect();
        }).then(function (server) {
          return server.getPrimaryService(BLE_PRINTER_SERVICE).then(function (service) {
            return service.getCharacteristic(BLE_PRINTER_WRITE_CHAR);
          });
        }).then(function (characteristic) {
          return { transport: 'webBluetooth', characteristic: characteristic, printer: printer };
        });
      }
      return Promise.reject(new Error('NO_BLUETOOTH_API'));
    }

    if (printer.type === 'usb') {
      if (!navigator.usb) return Promise.reject(new Error('NO_USB_API'));
      return navigator.usb.getDevices().then(function (devices) {
        var vp = printer.identifier.split(':');
        var device = devices.find(function (d) {
          return d.vendorId === parseInt(vp[0], 10) && d.productId === parseInt(vp[1], 10);
        });
        if (!device) throw new Error('Dispositivo USB não encontrado. Volte a ligar em Definições.');
        return device.open()
          .then(function () { return device.selectConfiguration(1); })
          .then(function () { return device.claimInterface(0); })
          .then(function () {
            var iface = device.configuration.interfaces[0].alternate;
            var outEndpoint = iface.endpoints.find(function (e) { return e.direction === 'out'; });
            if (!outEndpoint) throw new Error('Endpoint USB de saída não encontrado.');
            return { transport: 'webUsb', device: device, endpoint: outEndpoint.endpointNumber, printer: printer };
          });
      });
    }

    return Promise.reject(new Error('TIPO_DESCONHECIDO'));
  };

  function writeBytes(connection, bytes) {
    if (connection.transport === 'bluetoothSerial') {
      return new Promise(function (resolve, reject) {
        window.bluetoothSerial.write(bytes.buffer, resolve, function (err) {
          reject(new Error('Falha ao enviar dados para a impressora: ' + err));
        });
      });
    }
    if (connection.transport === 'webBluetooth') {
      // Fragmenta em blocos de 180 bytes (limite comum de MTU em GATT writes)
      var chunks = [];
      for (var i = 0; i < bytes.length; i += 180) chunks.push(bytes.slice(i, i + 180));
      return chunks.reduce(function (chain, chunk) {
        return chain.then(function () { return connection.characteristic.writeValue(chunk); });
      }, Promise.resolve());
    }
    if (connection.transport === 'webUsb') {
      return connection.device.transferOut(connection.endpoint, bytes);
    }
    return Promise.reject(new Error('TRANSPORTE_DESCONHECIDO'));
  }

  /** Envia um recibo de texto para uma impressora guardada. Faz fallback para
   *  impressão do sistema caso não exista nenhuma API de ligação disponível. */
  Printer.print = function (printer, text, opts) {
    if (!printer) return Printer.printViaSystem(text);
    return Printer.buildReceiptBytes(text, opts).then(function (bytes) {
      return Printer.connect(printer).then(function (connection) {
        return writeBytes(connection, bytes);
      });
    });
  };

  /** Alternativa universal: abre o diálogo de impressão do sistema (útil em
   *  testes, ambientes sem impressora térmica emparelhada, ou impressoras
   *  Wi-Fi/rede geridas pelo próprio sistema operativo). */
  Printer.printViaSystem = function (text) {
    return new Promise(function (resolve) {
      var win = window.open('', '_blank', 'width=380,height=600');
      if (!win) { resolve(false); return; }
      win.document.write(
        '<html><head><title>Recibo</title><style>' +
        'body{font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;' +
        'font-size:12px;padding:12px;}</style></head><body>' +
        text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
        '</body></html>'
      );
      win.document.close();
      win.focus();
      setTimeout(function () { win.print(); resolve(true); }, 300);
    });
  };

  window.Printer = Printer;
})(window);
