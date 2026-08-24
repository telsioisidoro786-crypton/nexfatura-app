#!/usr/bin/env node
/**
 * hooks/fix-gradle-memory.js — NexFatura v1.7.1
 *
 * A máquina de build tem 3,8 GB RAM. O cordova-android REGENERA o
 * platforms/android/gradle.properties com -Xmx2048m a cada prepare/build —
 * o Windows mata o daemon («Gradle build daemon disappeared») e o build morre.
 * Já falhou assim 2× (23/08 e 24/08/2026).
 *
 * Este hook after_prepare repõe -Xmx1024m DEPOIS da regeneração e antes do
 * Gradle arrancar — auto-curativo, sem passo manual esquecido.
 * Referência: vault [[Build e Distribuição]].
 */
module.exports = function (ctx) {
  'use strict';
  var path = require('path');
  var fs = require('fs');

  var gp = path.join(ctx.opts.projectRoot, 'platforms', 'android', 'gradle.properties');
  if (!fs.existsSync(gp)) return;

  var content = fs.readFileSync(gp, 'utf8');
  if (/org\.gradle\.jvmargs=.*-Xmx(2048|[3-9]\d{3})m/.test(content)) {
    // v1.8.1 — dedupe: se o comentário já lá está de uma corrida anterior,
    // repõe APENAS a linha jvmargs (antes acumulava um comentário por build).
    var comment = '# Máquina de build: 4 GB RAM — Xmx maior faz o Windows matar o daemon\n';
    if (content.indexOf(comment.trim()) === -1) {
      content = content.replace(
        /org\.gradle\.jvmargs=.*/g,
        comment + 'org.gradle.jvmargs=-Xmx1024m'
      );
    } else {
      content = content.replace(/org\.gradle\.jvmargs=.*/g, 'org.gradle.jvmargs=-Xmx1024m');
    }
    fs.writeFileSync(gp, content, 'utf8');
    console.log('fix-gradle-memory: org.gradle.jvmargs reposto para -Xmx1024m');
  }
};
