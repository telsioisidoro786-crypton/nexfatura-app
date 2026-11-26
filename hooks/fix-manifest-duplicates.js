#!/usr/bin/env node
/**
 * hooks/fix-manifest-duplicates.js — NexFatura v1.16.1
 *
 * Corrige conflitos de manifest/resources no Android Gradle Plugin 8 que
 * quebravam o build de release:
 *
 *   1. plugin.xml — phonegap-plugin-barcodescanner:
 *      remove `uses-feature camera required="true"` (o ML Kit já declara
 *      `required="false"`).
 *   2. plugin.xml — cordova-bluetooth-printer-plugin:
 *      remove `BLUETOOTH maxSdkVersion="30"` (o bluetooth-serial já declara
 *      `BLUETOOTH`).
 * Roda no before_prepare para que o config_munge gerado já venha limpo.
 * Persiste a correção mesmo depois de `npm install` / reinstall de plugins.
 *
 * A correção de res/values/strings.xml (app_name/launcher_name/activity_name
 * duplicados com cdv_strings.xml) fica em hooks/fix-strings-duplicates.js,
 * registrado no after_prepare — o arquivo só existe depois do prepare.
 */
'use strict';

var fs = require('fs');
var path = require('path');

var root = process.env.CORDOVA_PROJECT_ROOT || path.join(__dirname, '..');

var REMOCOES_PLUGIN = [
  {
    arquivo: ['plugins', 'phonegap-plugin-barcodescanner', 'plugin.xml'],
    padrao: /\s*<uses-feature android:name="android\.hardware\.camera" android:required="true"\s*\/>/g,
    descricao: 'uses-feature camera required=true (barcodescanner)',
  },
  {
    arquivo: ['node_modules', 'phonegap-plugin-barcodescanner', 'plugin.xml'],
    padrao: /\s*<uses-feature android:name="android\.hardware\.camera" android:required="true"\s*\/>/g,
    descricao: 'uses-feature camera required=true (barcodescanner/node_modules)',
  },
  {
    arquivo: ['plugins', 'cordova-bluetooth-printer-plugin', 'plugin.xml'],
    padrao: /\s*<uses-permission android:name="android\.permission\.BLUETOOTH" android:maxSdkVersion="30"\s*\/>/g,
    descricao: 'BLUETOOTH maxSdkVersion=30 (printer)',
  },
  {
    arquivo: ['plugins', 'cordova-plugin-root-detection', 'src', 'android', 'RootDetection.java'],
    padrao: /\s*\/\/ Retornar resultado JSON[\s\S]*?\n    \} catch \(JSONException e\) \{\n      callbackContext\.error\(e\.getMessage\(\)\);\n    \}/,
    substituto: '\n    // Retornar resultado JSON (put de boolean/String não lanca JSONException)\n    JSONArray result = new JSONArray();\n    result.put(rooted);\n    result.put(details.toString());\n    callbackContext.success(result);',
    descricao: 'catch JSONException removido do RootDetection.java',
  },
];

function aplicarPlugin(item) {
  var alvo = path.join.apply(path, [root].concat(item.arquivo));
  if (!fs.existsSync(alvo)) return;
  var original = fs.readFileSync(alvo, 'utf8');
  var corrigido = original.replace(item.padrao, item.substituto || '');
  if (corrigido === original) return;
  fs.writeFileSync(alvo, corrigido, 'utf8');
  console.log('fix-manifest-duplicates: removido ' + item.descricao);
}

module.exports = function () {
  REMOCOES_PLUGIN.forEach(aplicarPlugin);
};
