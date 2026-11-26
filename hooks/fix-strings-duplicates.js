#!/usr/bin/env node
/**
 * hooks/fix-strings-duplicates.js — NexFatura v1.16.1
 *
 * Remove de res/values/strings.xml as strings app_name, launcher_name e
 * activity_name, que duplicam as de cdv_strings.xml (gerado pelo <name> do
 * widget) e fazem o AGP 8 falhar em `mergeReleaseResources` com
 * "Duplicate resources".
 *
 * Roda no after_prepare (o arquivo só é gerado durante o prepare).
 */
'use strict';

var fs = require('fs');
var path = require('path');

var root = process.env.CORDOVA_PROJECT_ROOT || path.join(__dirname, '..');

module.exports = function () {
  var alvo = path.join(root, 'platforms', 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (!fs.existsSync(alvo)) return;

  var original = fs.readFileSync(alvo, 'utf8');
  var corrigido = original
    .replace(/\s*<string name="app_name">[^<]*<\/string>/g, '')
    .replace(/\s*<string name="launcher_name">[^<]*<\/string>/g, '')
    .replace(/\s*<string name="activity_name">[^<]*<\/string>/g, '');

  if (corrigido === original) return;

  fs.writeFileSync(alvo, corrigido, 'utf8');
  console.log('fix-strings-duplicates: removidas app_name/launcher_name/activity_name duplicadas');
};
