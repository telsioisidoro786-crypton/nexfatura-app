/**
 * scanner.js — Módulo de Leitura de Código de Barras via Câmera
 */
(function (window) {
  'use strict';

  var Scanner = {};

  Scanner.scan = function () {
    return new Promise(function (resolve, reject) {
      // 1. Verificar se está a rodar no dispositivo Android (Cordova)
      if (!window.cordova || !cordova.plugins || !cordova.plugins.barcodeScanner) {
        // Fallback para teste no navegador (prompt manual)
        var manualCode = prompt('Modo Navegador: Digite ou simule o código de barras:');
        if (manualCode) {
          return resolve(manualCode);
        } else {
          return reject(new Error('Leitura cancelada.'));
        }
      }

      // 2. Opções de configuração do scanner da câmera
      var options = {
        preferFrontCamera: false, // Usar câmera traseira
        showFlipCameraButton: true, // Permitir trocar de câmera
        showTorchButton: true, // Permitir ligar a lanterna/flash
        torchOn: false,
        saveHistory: false,
        prompt: "Posicione o código de barras dentro do retângulo",
        resultDisplayDuration: 500,
        formats: "EAN_13,EAN_8,CODE_128,QR_CODE,UPC_A,UPC_E",
        orientation: "portrait",
        disableAnimations: true,
        disableSuccessBeep: false
      };

      // 3. Chamar a câmera nativa
      cordova.plugins.barcodeScanner.scan(
        function (result) {
          if (!result.cancelled && result.text) {
            resolve(result.text);
          } else {
            reject(new Error('CANCELLED'));
          }
        },
        function (error) {
          reject(error);
        },
        options
      );
    });
  };

  window.Scanner = Scanner;
})(window);