/**
 * app.js — Mini-PDV Offline (NexFatura)
 * Main SPA shell: routing between modules, global state, shared UI helpers
 * (currency formatting, toasts, confirm dialogs, splash screen handler).
 */
(function (window) {
  'use strict';

  var App = {
    state: {
      currentView: 'pdv',
      activeRegisterSession: null, // populated on init / after open/close
      currentUser: null,           // v3 — utilizador autenticado { id, username, role }
      cart: [] // { productId, name, price, qty, stockQuantity }
    },
    views: ['pdv', 'products', 'register', 'customers', 'deliveries', 'purchases', 'reports', 'settings'], // v4 'purchases' · v5 'deliveries'
    updateConfig: {
      manifestUrl: 'https://telsioisidoro786-crypton.github.io/nexfatura-updates/update.json',
  version: '1.11.0',
  versionCode: 11100,
      checkIntervalMs: 24 * 60 * 60 * 1000
    }
  };

 // -----------------------------------------------------------------------
  // Splash Screen Handler
  // -----------------------------------------------------------------------
  function hideSplashScreen() {
    var splash = document.getElementById('app-splash-screen');
    if (splash) {
      setTimeout(function () {
        splash.classList.add('fade-out');
        setTimeout(function () {
          if (splash && splash.parentNode) {
            splash.parentNode.removeChild(splash);
          }
        }, 500);
      }, 1200);
    }
  }

  // -----------------------------------------------------------------------
  // Onboarding Handler
  // -----------------------------------------------------------------------
  var currentSlide = 1;
  var totalSlides = 3;

  function initOnboarding() {
    var onboardingEl = document.getElementById('app-onboarding');
    var btnNext = document.getElementById('btn-next-onboarding');
    var btnSkip = document.getElementById('btn-skip-onboarding');

    if (!onboardingEl) return;

    var hasSeenOnboarding = localStorage.getItem('nexfatura_onboarding_seen');
    if (hasSeenOnboarding) {
      onboardingEl.classList.add('hidden');
      return;
    }

    onboardingEl.classList.remove('hidden');

    function showSlide(index) {
      currentSlide = index;
      document.querySelectorAll('.onboarding-slide').forEach(function (slide) {
        slide.classList.toggle('active', parseInt(slide.getAttribute('data-slide')) === index);
      });
      document.querySelectorAll('.onboarding-dots .dot').forEach(function (dot) {
        dot.classList.toggle('active', parseInt(dot.getAttribute('data-target')) === index);
      });

      if (currentSlide === totalSlides) {
        btnNext.textContent = 'Começar a Usar';
      } else {
        btnNext.textContent = 'Próximo';
      }
    }

    function finishOnboarding() {
      localStorage.setItem('nexfatura_onboarding_seen', 'true');
      onboardingEl.classList.add('hidden');
    }

    if (btnNext) {
      btnNext.addEventListener('click', function () {
        if (currentSlide < totalSlides) {
          showSlide(currentSlide + 1);
        } else {
          finishOnboarding();
        }
      });
    }

    if (btnSkip) {
      btnSkip.addEventListener('click', finishOnboarding);
    }
  }

  // -----------------------------------------------------------------------
  // Currency (Kwanza)
  // -----------------------------------------------------------------------
  App.formatKz = function (value) {
    var n = Number(value) || 0;
    var fixed = n.toFixed(2).replace('.', ',');
    var parts = fixed.split(',');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return parts.join(',') + ' Kz';
  };

  /**
   * Converte o texto de um input monetário em número.
   * Aceita tanto valores do teclado numérico («10.50», decimal com ponto,
   * formato que os campos <input type="number"> devolvem) quanto texto no
   * formato pt/AO colado ou digitado («12.500,50»: «.» milhares, «,» decimal).
   * Regra para um único ponto sem vírgula: 1-2 casas decimais ⇒ decimal;
   * exatamente 3 casas com parte inteira de 1-3 dígitos ⇒ milhar («1.250»⇒1250),
   * exceto quando começa por 0 («0.500»⇒0,5).
   */
  App.parseCurrencyInput = function (str) {
    if (typeof str === 'number') return isFinite(str) ? str : 0;
    if (!str) return 0;
    var s = String(str).trim().replace(/[^\d,.-]/g, '');
    if (!s) return 0;
    var hasComma = s.indexOf(',') !== -1;
    var hasDot = s.indexOf('.') !== -1;
    var cleaned;
    if (hasComma && hasDot) {
      cleaned = s.replace(/\./g, '').replace(/,/g, '.');
    } else if (hasComma) {
      var cParts = s.split(',');
      var cLast = cParts.pop();
      cleaned = cParts.join('') + '.' + cLast;
    } else if (hasDot) {
      var dParts = s.split('.');
      if (dParts.length > 2) {
        cleaned = dParts.join('');
      } else {
        var intPart = dParts[0];
        var fracPart = dParts[1] || '';
        // Milhares nunca começam por «0» — «0.500» é decimal (0,5), não 500.
        // Fix: a verificação anterior exigia length > 1 e falhava para «0.»
        // isolado (bug apanhado pelos testes: '0.500' → 500).
        var leadingZero = intPart.charAt(0) === '0';
        var looksThousands = /^\d{1,3}$/.test(intPart) && fracPart.length === 3 && !leadingZero;
        cleaned = looksThousands ? intPart + fracPart : s;
      }
    } else {
      cleaned = s;
    }
    var n = parseFloat(cleaned);
    return isNaN(n) ? 0 : Math.max(0, n);
  };

  App.formatDateTime = function (isoString) {
    var d = new Date(isoString);
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var yy = d.getFullYear();
    var hh = String(d.getHours()).padStart(2, '0');
    var min = String(d.getMinutes()).padStart(2, '0');
    return dd + '/' + mm + '/' + yy + ' ' + hh + ':' + min;
  };

  /**
   * v7 — data de HOJE no fuso local em formato AAAA-MM-DD. Substitui
   * `new Date().toISOString().slice(0,10)` nos nomes de ficheiros: entre a
   * meia-noite e a 01:00 (Angola = UTC+1) o ISO devolvia o dia anterior.
   */
  App.localDateStamp = function () {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  };

  /**
   * Escapa HTML de valores dinâmicos antes de serem injetados em innerHTML.
   * Helper central — substitui as cópias locais que existiam em cada módulo.
   * v1.7.1 (Sprint 3) — função PURA (sem DOM: testável e mais rápida) que
   * escapa TAMBÉM aspas e backtick. Antes, value="' + escapeHtml(x) + '"
   * deixava um nome com " sair do atributo e injetar atributos/eventos
   * (a CSP bloqueava a execução, mas o formulário partia na mesma).
   */
  App.escapeHtml = function (str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/`/g, '&#96;');
  };

  // ================================================================
  // NOVO: VERIFICAÇÃO DE PERMISSÃO DA CÂMARA (Android)
  // ================================================================
  
  /**
   * Verifica e solicita permissão da câmara em tempo de execução (Android 6+)
   * @param {Function} callbackSuccess - Função chamada se a permissão for concedida
   * @param {Function} callbackError - Função chamada se a permissão for negada (opcional)
   */
  App.checkCameraPermission = function(callbackSuccess, callbackError) {
    // Se não estiver no Cordova/Android, chama o sucesso diretamente (PC/Web)
    if (!window.cordova || !cordova.plugins || !cordova.plugins.permissions) {
      console.log('🌐 Sem Cordova/permissões - executando callback diretamente');
      if (typeof callbackSuccess === 'function') callbackSuccess();
      return;
    }

    var permissions = cordova.plugins.permissions;

    // Verificar se a permissão já foi concedida
    permissions.checkPermission(permissions.CAMERA, function(status) {
      if (status.hasPermission) {
        console.log('✅ Permissão da câmara já concedida');
        if (typeof callbackSuccess === 'function') callbackSuccess();
      } else {
        // Solicitar permissão
        console.log('📱 Solicitando permissão da câmara...');
        permissions.requestPermission(permissions.CAMERA, function(status) {
          if (status.hasPermission) {
            console.log('✅ Permissão da câmara concedida');
            if (typeof callbackSuccess === 'function') callbackSuccess();
          } else {
            console.warn('❌ Permissão da câmara negada');
            App.toast(App.t('camera.permission_required'), 'error');
            if (typeof callbackError === 'function') callbackError();
          }
        }, function() {
          console.error('❌ Erro ao solicitar permissão da câmara');
          App.toast(App.t('camera.permission_error'), 'error');
          if (typeof callbackError === 'function') callbackError();
        });
      }
    }, function() {
      // Erro ao verificar permissão - tenta executar mesmo assim
      console.warn('⚠️ Erro ao verificar permissão - executando callback');
      if (typeof callbackSuccess === 'function') callbackSuccess();
    });
  };

  // ================================================================
  // NOVO: Função wrapper para iniciar o scanner com verificação
  // ================================================================
  
  /**
   * Inicia o scanner após verificar permissão da câmara
   * @param {Function} scannerFunction - Função que inicia o scanner
   * @param {Function} onError - Função chamada se a permissão for negada (opcional)
   */
  App.startScannerWithPermission = function(scannerFunction, onError) {
    App.checkCameraPermission(
      function() {
        // Permissão concedida - executar o scanner
        if (typeof scannerFunction === 'function') {
          scannerFunction();
        }
      },
      function() {
        // Permissão negada - executar callback de erro se existir
        if (typeof onError === 'function') {
          onError();
        }
      }
    );
  };

  // ================================================================
  // FIM DAS FUNÇÕES DE PERMISSÃO
  // ================================================================

  // -----------------------------------------------------------------------
  // Exportação de ficheiros (backup .json, histórico .csv, etc.)
  // -----------------------------------------------------------------------
  function isCordovaApp() {
    return !!window.cordova;
  }

  /** Garante que o 'deviceready' já disparou antes de usar plugins Cordova. */
  function waitForDeviceReady() {
    if (!isCordovaApp()) return Promise.resolve();
    if (window.cordova.file) return Promise.resolve(); // deviceready já disparou
    return new Promise(function (resolve) {
      document.addEventListener('deviceready', function () { resolve(); }, { once: true });
      setTimeout(resolve, 3000); // salvaguarda
    });
  }

  function getAppStorageDirectoryEntry() {
    var dirUrl = window.cordova.file.externalDataDirectory || window.cordova.file.dataDirectory;
    if (!dirUrl) return Promise.reject(new Error('Diretório de armazenamento indisponível neste dispositivo.'));
    return new Promise(function (resolve, reject) {
      window.resolveLocalFileSystemURL(dirUrl, resolve, function () {
        reject(new Error('Não foi possível aceder ao armazenamento do dispositivo.'));
      });
    });
  }

  function writeFileToCordova(dirEntry, filename, contents, mimeType) {
    return new Promise(function (resolve, reject) {
      dirEntry.getFile(filename, { create: true, exclusive: false }, function (fileEntry) {
        fileEntry.createWriter(function (writer) {
          writer.onerror = function () { reject(new Error('Falha ao escrever o ficheiro.')); };
          writer.onwriteend = function () {
            writer.onwriteend = function () { resolve(fileEntry); };
            writer.write(new Blob([contents], { type: mimeType }));
          };
          writer.truncate(0);
        }, function () { reject(new Error('Não foi possível preparar o ficheiro para escrita.')); });
      }, function () { reject(new Error('Não foi possível criar o ficheiro.')); });
    });
  }

  function shareOrOpenFile(fileEntry, mimeType, shareMessage) {
    var fileUrl = fileEntry.nativeURL || fileEntry.toURL();
    return new Promise(function (resolve, reject) {
      if (window.plugins && window.plugins.socialsharing) {
        window.plugins.socialsharing.shareWithOptions(
          { message: shareMessage || 'NexFatura', files: [fileUrl] },
          resolve,
          reject
        );
      } else if (window.cordova && window.cordova.plugins && window.cordova.plugins.fileOpener2) {
        window.cordova.plugins.fileOpener2.open(fileUrl, mimeType, { success: resolve, error: reject });
      } else {
        reject(new Error('NO_SHARE_PLUGIN'));
      }
    });
  }

  function downloadViaBrowser(filename, contents, mimeType) {
    var blob = new Blob([contents], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /**
   * v1.8.1 (B2) — célula de CSV pronta para Excel português (delimitador
   * «;»): números com vírgula decimal e 2 casas («1500,50» — o ponto era
   * lido como texto/data); null/undefined/NaN viram célula VAZIA (nunca o
   * literal «undefined»); strings com " ; \n quebradas são escapadas.
   * Puro/testável.
   */
  App.csvCell = function (value) {
    if (value == null || value === '') return '';
    if (typeof value === 'number') {
      if (!isFinite(value)) return '';
      return value.toFixed(2).replace('.', ',');
    }
    if (typeof value === 'string') {
      if (/[",;\n]/.test(value)) return '"' + value.replace(/"/g, '""') + '"';
      return value;
    }
    return String(value);
  };

  App.saveOrShareFile = function (filename, contents, mimeType, shareMessage) {
    if (isCordovaApp()) {
      return waitForDeviceReady()
        .then(getAppStorageDirectoryEntry)
        .then(function (dirEntry) { return writeFileToCordova(dirEntry, filename, contents, mimeType); })
        .then(function (fileEntry) {
          return shareOrOpenFile(fileEntry, mimeType, shareMessage).catch(function (err) {
            console.warn('Partilha indisponível; ficheiro gravado localmente.', err);
            App.toast(App.t('app.file_saved'), 'info');
          });
        });
    }
    downloadViaBrowser(filename, contents, mimeType);
    return Promise.resolve();
  };

  /**
   * v3 — Grava um ficheiro silenciosamente (sem abrir a folha de partilha),
   * numa subpasta indicada, dentro do armazenamento externo da app.
   * Usado pelo backup automático diário. Em browser dev não faz nada
   * (resolve false) para não incomodar com downloads automáticos.
   */
  App.saveFileSilent = function (subfolder, filename, contents, mimeType) {
    if (!isCordovaApp() || !window.cordova.file) return Promise.resolve(false);
    return waitForDeviceReady().then(function () {
      var baseDirUrl = window.cordova.file.externalDataDirectory || window.cordova.file.dataDirectory;
      if (!baseDirUrl) throw new Error('Armazenamento indisponível.');
      return new Promise(function (resolve, reject) {
        window.resolveLocalFileSystemURL(baseDirUrl, resolve, reject);
      }).then(function (baseDir) {
        return new Promise(function (resolve, reject) {
          baseDir.getDirectory(subfolder, { create: true, exclusive: false }, resolve, reject);
        });
      }).then(function (targetDir) {
        return writeFileToCordova(targetDir, filename, contents, mimeType);
      }).then(function () { return true; });
    });
  };

  // -----------------------------------------------------------------------
  // Atualizações privadas (APK hospedado no GitHub Pages)
  // -----------------------------------------------------------------------
  function isSafeHttpsUrl(value) {
    try { return new URL(value).protocol === 'https:'; } catch (err) { return false; }
  }

  function sha256Hex(buffer) {
    if (!window.crypto || !window.crypto.subtle) {
      return Promise.reject(new Error('A validação SHA-256 não é suportada neste dispositivo.'));
    }
    return window.crypto.subtle.digest('SHA-256', buffer).then(function (hash) {
      return Array.prototype.map.call(new Uint8Array(hash), function (byte) {
        return byte.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function updateStatus(message, kind) {
    var status = document.getElementById('settings-update-status');
    if (!status) return;
    status.textContent = message;
    status.className = 'update-status update-status-' + (kind || 'neutral');
  }

  function validUpdate(data) {
    return data && Number.isInteger(data.versionCode) && data.versionCode > 0 &&
      typeof data.version === 'string' && typeof data.downloadUrl === 'string' &&
      typeof data.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(data.sha256) &&
      isSafeHttpsUrl(data.downloadUrl);
  }

  App.getAutoUpdateCheck = function () {
    return localStorage.getItem('nexfatura_auto_update') !== 'false';
  };

  App.setAutoUpdateCheck = function (enabled) {
    localStorage.setItem('nexfatura_auto_update', enabled ? 'true' : 'false');
  };

  App.checkForUpdates = function (showFeedback) {
    if (!isSafeHttpsUrl(App.updateConfig.manifestUrl)) {
      return Promise.reject(new Error('O endereço de atualização não é HTTPS.'));
    }
    updateStatus('A verificar atualizações…', 'checking');
    return fetch(App.updateConfig.manifestUrl, { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('Servidor respondeu ' + response.status + '.');
        return response.json();
      })
      .then(function (update) {
        if (!validUpdate(update)) throw new Error('O manifesto de atualização é inválido.');
        if (update.versionCode <= App.updateConfig.versionCode) {
          updateStatus('A aplicação está atualizada.', 'success');
          if (showFeedback) App.toast(App.t('updates.already_latest'), 'success');
          return null;
        }
        updateStatus('Nova versão ' + update.version + ' disponível.', 'available');
        App.showUpdateDialog(update);
        return update;
      })
      .catch(function (err) {
        console.error('Falha ao verificar atualizações:', err);
        updateStatus('Não foi possível verificar atualizações.', 'error');
        if (showFeedback) App.toast(App.t('updates.check_failed'), 'error');
        throw err;
      });
  };

  App.showUpdateDialog = function (update) {
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = '<div class="modal-box update-dialog-box">' +
      '<div class="modal-box-header"><h2>Atualização disponível</h2></div>' +
      '<p class="update-dialog-version"></p><p class="update-dialog-notes"></p>' +
      '<div class="update-progress hidden"><div class="update-progress-bar"><span></span></div><p></p></div>' +
      '<div class="confirm-actions"><button type="button" class="btn btn-ghost" data-action="later">Mais tarde</button>' +
      '<button type="button" class="btn btn-primary" data-action="install">Baixar e instalar</button></div></div>';
    overlay.querySelector('.update-dialog-version').textContent = 'Versão ' + update.version + (update.fileSize ? ' • ' + update.fileSize : '');
    overlay.querySelector('.update-dialog-notes').textContent = Array.isArray(update.changelog) ? update.changelog.join('\n') : 'Uma nova versão está pronta para instalar.';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });
    function close() { overlay.classList.remove('modal-visible'); setTimeout(function () { overlay.remove(); }, 200); }
    overlay.querySelector('[data-action="later"]').addEventListener('click', close);
    overlay.querySelector('[data-action="install"]').addEventListener('click', function () { App.downloadAndInstallUpdate(update, overlay); });
  };

  App.downloadAndInstallUpdate = function (update, overlay) {
    var button = overlay.querySelector('[data-action="install"]');
    var progress = overlay.querySelector('.update-progress');
    var progressText = progress.querySelector('p');
    button.disabled = true;
    progress.classList.remove('hidden');
    progressText.textContent = 'A transferir atualização…';
    fetch(update.downloadUrl, { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('Não foi possível baixar o APK.');
        return response.arrayBuffer();
      })
      .then(function (buffer) {
        progressText.textContent = 'A validar o ficheiro…';
        return sha256Hex(buffer).then(function (actualHash) {
          if (actualHash.toLowerCase() !== update.sha256.toLowerCase()) throw new Error('A validação SHA-256 falhou.');
          return buffer;
        });
      })
      .then(function (buffer) {
        if (!isCordovaApp() || !window.cordova.file || !window.cordova.plugins || !window.cordova.plugins.fileOpener2) {
          throw new Error('O instalador nativo não está disponível nesta versão da aplicação.');
        }
        return getAppStorageDirectoryEntry().then(function (dirEntry) {
          return writeFileToCordova(dirEntry, 'nexfatura-update.apk', buffer, 'application/vnd.android.package-archive');
        });
      })
      .then(function (fileEntry) {
        progressText.textContent = 'A abrir o instalador Android…';
        return new Promise(function (resolve, reject) {
          window.cordova.plugins.fileOpener2.open(fileEntry.nativeURL || fileEntry.toURL(), 'application/vnd.android.package-archive', { success: resolve, error: reject });
        });
      })
      .then(function () { App.toast(App.t('updates.install_confirm'), 'success'); })
      .catch(function (err) {
        console.error('Falha ao instalar atualização:', err);
        progress.classList.add('hidden');
        button.disabled = false;
        App.toast(err.message || App.t('updates.install_failed'), 'error');
      });
  };

  // -----------------------------------------------------------------------
  // v1.7 — Log de erros persistente (anel em localStorage, máx. 50 entradas)
  // Antes um erro grave morria só no console do WebView: suporte remoto era
  // às cegas. Captura erros síncronos e promises rejeitadas sem handler,
  // guarda versão/vista/utilizador para diagnóstico, e nunca deixa o logger
  // rebentar a aplicação.
  // -----------------------------------------------------------------------
  var ERROR_LOG_KEY = 'nexfatura_errorlog';
  var ERROR_LOG_MAX = 50;

  function readErrorLog() {
    try { return JSON.parse(localStorage.getItem(ERROR_LOG_KEY) || '[]') || []; }
    catch (e) { return []; }
  }

  function pushErrorLog(kind, message, detail) {
    try {
      var entry = {
        at: new Date().toISOString(),
        version: App.updateConfig.version,
        view: App.state.currentView,
        user: App.state.currentUser ? App.state.currentUser.username : null,
        kind: kind,
        message: String(message == null ? '' : message).slice(0, 500),
        detail: detail ? String(detail.stack || detail).slice(0, 1500) : ''
      };
      var log = readErrorLog();
      // dedupe simples: mesmo erro repetido incrementa count em vez de crescer
      var last = log[log.length - 1];
      if (last && last.kind === entry.kind && last.message === entry.message && entry.at &&
          new Date(entry.at) - new Date(last.at) < 60000) {
        last.count = (last.count || 1) + 1;
        last.at = entry.at;
      } else {
        log.push(entry);
      }
      while (log.length > ERROR_LOG_MAX) log.shift();
      localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(log));
    } catch (e) { /* ignora — logging jamais pode falhar a app */ }
  }

  // v1.7 — guarda defensiva: o módulo tem de carregar em qualquer contexto
  // (WebView, browser, sandbox de testes sem DOM completo).
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('error', function (event) {
      pushErrorLog('error', event.message, event.error || (event.filename + ':' + event.lineno + ':' + event.colno));
    });
    window.addEventListener('unhandledrejection', function (event) {
      var reason = event.reason;
      pushErrorLog('promise', (reason && reason.message) || String(reason), reason && reason.stack);
    });
  }

  /** Entradas do log (mais recentes no fim). */
  App.getErrorLog = function () { return readErrorLog(); };
  /** Registo manual por módulos que apanham erros relevantes. */
  App.pushErrorLog = function (message, detail) { pushErrorLog('manual', message, detail); };
  App.clearErrorLog = function () { try { localStorage.removeItem(ERROR_LOG_KEY); } catch (e) {} };

// v1.12 — Offline sync queue: pending operations queued when offline, synced when back online
var syncQueue = {};
syncQueue.SYNC_QUEUE_STORE = 'syncQueue';

// Adicionar operacao à fila de sincronizacao
App.queueSyncOperation = function (operation, table, data) {
  if (!window.db) return;
  var entry = {};
  entry.operation = operation; // 'add', 'update', 'remove', 'clear'
  entry.table = table;
  entry.data = data || {};
  entry.timestamp = new Date().toISOString();
  entry.synced = false;

  window.db[syncQueue.SYNC_QUEUE_STORE].add(entry).then(function () {
    // Se online, tentar sincronizar imediatamente
    if (navigator.onLine) {
      App.processSyncQueue();
    }
  }).catch(function (err) {
    console.error('Failed to queue sync operation:', err);
  });
};

// Processar fila de sincronizacao
App.processSyncQueue = function () {
  if (!window.db) return;
  return window.db[syncQueue.SYNC_QUEUE_STORE].where('synced').equals(false).limit(5).toArray().then(function (entries) {
    if (entries.length === 0) return Promise.resolve();
    return Promise.all(entries.map(function (entry) {
      var table = window.db[entry.table];
      if (!table) return Promise.resolve();
      var promise;
      switch (entry.operation) {
        case 'add': promise = table.add(entry.data); break;
        case 'update': promise = table.update(entry.data.id, entry.data); break;
        case 'remove': promise = table.delete(entry.data.id); break;
        case 'clear': promise = table.clear(); break;
        default: promise = Promise.resolve();
      }
      if (promise) {
        return promise.then(function () {
          return window.db[syncQueue.SYNC_QUEUE_STORE].update(entry.id, { synced: true });
        }).catch(function (err) {
          // Se falhar, nao marcar como sincronizado – tenta novamente
          console.error('Sync failed for', entry.operation, 'on', entry.table, ':', err);
          return Promise.resolve();
        });
      }
    }))
  }).then(function () {
    // Remover entradas sincronizadas
    return window.db[syncQueue.SYNC_QUEUE_STORE].where('synced').equals(false).delete();
  });
};

// Escutar eventos de conexao para sincronizar automaticamente
if (window.addEventListener) {
  window.addEventListener('online', function () {
    console.log('[Offline] Back online, processing sync queue');
    App.processSyncQueue();
  });
}

  // -----------------------------------------------------------------------
  // Toasts
  // -----------------------------------------------------------------------
  App.toast = function (message, type) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    el.textContent = message;
    container.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('toast-visible'); });
    setTimeout(function () {
      el.classList.remove('toast-visible');
      setTimeout(function () { el.remove(); }, 250);
    }, 2600);
  };

  // -----------------------------------------------------------------------
  // Confirm dialog
  // -----------------------------------------------------------------------
  App.confirm = function (message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="confirm-box">' +
        '<p class="confirm-message"></p>' +
        '<div class="confirm-actions">' +
        '<button type="button" class="btn btn-ghost" data-action="cancel">' + (opts.cancelText || 'Cancelar') + '</button>' +
        '<button type="button" class="btn ' + (opts.dangerous ? 'btn-danger' : 'btn-primary') + '" data-action="confirm">' + (opts.confirmText || 'Confirmar') + '</button>' +
        '</div></div>';
      overlay.querySelector('.confirm-message').textContent = message;
      document.body.appendChild(overlay);
      requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

      function close(result) {
        overlay.classList.remove('modal-visible');
        setTimeout(function () { overlay.remove(); }, 200);
        resolve(result);
      }
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false);
      });
      overlay.querySelector('[data-action="cancel"]').addEventListener('click', function () { close(false); });
      overlay.querySelector('[data-action="confirm"]').addEventListener('click', function () { close(true); });
    });
  };

  // -----------------------------------------------------------------------
  // v1.8 (Sprint 4) — Autorização de gerente por PIN.
  // Modal que pede o PIN de um utilizador com perfil **admin» e devolve
  // Promise<{id, username} | null> (null = cancelado ou tentativas esgotadas).
  // Usa-se em ações sensíveis (ex.: devoluções em reports.js).
  //
  // Decisões:
  //  - NÃO conta para o lockout do login (Security.registerFailedAttempt):
  //    é uma confirmação de intenção, não uma tentativa de entrada — e um
  //    gerente não pode ficar impedido de autorizar porque um cliente
  //    se apoderou do teclado entretanto. Limite próprio: 3 tentativas.
  //  - Aceita o PIN de QUALQUER admin ativo (lojas têm mais que um gerente).
  //  - Migra legacy hash → PBKDF2 em caso de sucesso (mesmo padrão do login).
  // -----------------------------------------------------------------------
  App.requestManagerPin = function (titleText) {
    return new Promise(function (resolveOuter) {
      var MAX_TRIES = 3;
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.innerHTML =
        '<div class="confirm-box">' +
        '<p class="confirm-message"><strong></strong></p>' +
        '<input id="manager-pin-input" type="password" class="input-field" inputmode="numeric" ' +
        'autocomplete="off" maxlength="12" placeholder="PIN do gerente">' +
        '<p id="manager-pin-hint" class="card-subtitle"></p>' +
        '<div class="confirm-actions">' +
        '<button type="button" class="btn btn-ghost" data-action="cancel">Cancelar</button>' +
        '<button type="button" class="btn btn-primary" data-action="confirm">Autorizar</button>' +
        '</div></div>';
      overlay.querySelector('.confirm-message strong').textContent = titleText || 'Autorização de Gerente';
      document.body.appendChild(overlay);
      requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

      var input = overlay.querySelector('#manager-pin-input');
      var hint = overlay.querySelector('#manager-pin-hint');
      var settled = false;
      var tries = 0;

      function close(result) {
        if (settled) return;
        settled = true;
        overlay.classList.remove('modal-visible');
        setTimeout(function () { overlay.remove(); }, 200);
        resolveOuter(result);
      }

      function attempt() {
        var pin = String(input.value || '');
        if (!pin) {
          hint.textContent = 'Introduza o PIN.';
          return;
        }
        window.db.users.where('active').equals(1).toArray().then(function (users) {
          var admins = users.filter(function (u) {
            return String(u.role || '').toLowerCase().trim() === 'admin';
          });
          var chain = Promise.resolve(null);
          admins.forEach(function (u) {
            chain = chain.then(function (found) {
              if (found) return found;
              return window.Security.verifyPin(pin, u.pinHash).then(function (res) {
                if (!res.ok) return null;
                // Migração silenciosa de hash legado → PBKDF2 (idempotente).
                if (res.needsUpgrade && typeof window.Security.hashPin === 'function') {
                  window.db.users.update(u.id, { pinHash: window.Security.hashPin(pin) })
                    .catch(function () { /* best-effort */ });
                }
                return { id: u.id, username: u.username };
              }).catch(function () { return null; });
            });
          });
          return chain.then(function (manager) {
            if (manager) { close(manager); return; }
            tries += 1;
            if (tries >= MAX_TRIES) {
              close(null);
              App.toast(App.t('auth.manager.auth_cancelled'), 'error');
              return;
            }
            hint.textContent = 'PIN incorreto (' + (MAX_TRIES - tries) + ' tentativa(s) restante(s)).';
            input.value = '';
            input.focus();
          });
        }).catch(function (err) {
          console.error(err);
          hint.textContent = 'Erro ao verificar utilizadores.';
        });
      }

      overlay.addEventListener('click', function (e) { if (e.target === overlay) close(null); });
      overlay.querySelector('[data-action="cancel"]').addEventListener('click', function () { close(null); });
      overlay.querySelector('[data-action="confirm"]').addEventListener('click', attempt);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); attempt(); }
      });
      setTimeout(function () { input.focus(); }, 250);
    });
  };

  // -----------------------------------------------------------------------
  // v1.8 (Sprint 4) — Pager incremental para listas grandes.
  // Relatórios/produtos/compras desenhavam TODAS as linhas de uma vez —
  // com milhares de registos a WebView engasgava (DOM, não fetch, é o
  // gargalo). O pager corta o RENDER em páginas com botão «Mostrar mais».
  //
  // Uso no módulo:
  //   var pager = App.createListPager({ pageSize: 50, onMore: renderList });
  //   function refresh() { ...; pager.reset(); renderList(); }
  //   function renderList() {
  //     els.list.innerHTML = '';
  //     pager.paginate(filtered, function (slice) { slice.forEach(row...); }, els.list);
  //   }
  // -----------------------------------------------------------------------
  App.createListPager = function (opts) {
    opts = opts || {};
    var pageSize = opts.pageSize || 50;
    var shown = pageSize;

    return {
      /** Recomeça na primeira página (refresh ou mudança de filtro). */
      reset: function () { shown = pageSize; },
      /**
       * Desenha a página atual e gere o botão «Mostrar mais».
       * @param {Array} filtered lista COMPLETA já filtrada
       * @param {Function} renderSlice(slice) desenha apenas as linhas
       * @param {HTMLElement} container recebe as linhas E o botão
       */
      paginate: function (filtered, renderSlice, container) {
        var slice = filtered.slice(0, shown);
        renderSlice(slice);
        // Remove botão anterior (re-render completo a cada página).
        var old = container.querySelector('.list-load-more');
        if (old) old.remove();
        var remaining = filtered.length - slice.length;
        if (remaining <= 0) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-outline btn-block list-load-more';
        btn.textContent = 'Mostrar mais (' + remaining + ' restantes)';
        btn.addEventListener('click', function () {
          shown += pageSize;
          if (typeof opts.onMore === 'function') opts.onMore();
        });
        container.appendChild(btn);
      }
    };
  };

  // -----------------------------------------------------------------------
  // Tab bar — submenu «Mais» (Caixa Físico, Relatórios, Compras, Definições)
  // Os itens do submenu mantêm .tab-btn + data-view, por isso a navegação
  // (binding em boot) e as permissões de perfil (auth.js) funcionam sem
  // alterações. Aqui só controlamos abrir/fechar e o estado ativo.
  // -----------------------------------------------------------------------
  App.MORE_TAB_VIEWS = ['register', 'reports', 'purchases', 'settings'];

  function closeTabSubmenu() {
    var menu = document.getElementById('tab-submenu');
    var moreBtn = document.getElementById('tab-more-btn');
    if (menu) menu.classList.remove('open');
    if (moreBtn) {
      moreBtn.classList.remove('open');
      moreBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function toggleTabSubmenu(force) {
    var menu = document.getElementById('tab-submenu');
    var moreBtn = document.getElementById('tab-more-btn');
    if (!menu || !moreBtn) return;
    var willOpen = typeof force === 'boolean'
      ? force
      : !menu.classList.contains('open');
    menu.classList.toggle('open', willOpen);
    moreBtn.classList.toggle('open', willOpen);
    moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  function initTabSubmenu() {
    var moreBtn = document.getElementById('tab-more-btn');
    var menu = document.getElementById('tab-submenu');
    if (!moreBtn || !menu) return;

    // Índice por item para a animação em cascata (CSS usa --i no delay).
    Array.prototype.forEach.call(menu.querySelectorAll('.submenu-item'), function (item, i) {
      item.style.setProperty('--i', String(i));
    });

    moreBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleTabSubmenu();
    });

    // Fecha ao tocar fora do botão «Mais» e do popover.
    document.addEventListener('click', function (e) {
      if (!menu.classList.contains('open')) return;
      if (moreBtn.contains(e.target) || menu.contains(e.target)) return;
      closeTabSubmenu();
    });

    // Acessibilidade: Esc fecha o submenu.
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeTabSubmenu();
    });
  }

  // -----------------------------------------------------------------------
  // Router
  // -----------------------------------------------------------------------
  App.navigate = function (viewName) {
    if (App.views.indexOf(viewName) === -1) viewName = 'pdv';
    // v3 — respeita as permissões do perfil autenticado.
    if (window.Auth && !window.Auth.canAccess(viewName)) viewName = 'pdv';
    App.state.currentView = viewName;

    App.views.forEach(function (v) {
      var section = document.getElementById('view-' + v);
      if (section) section.classList.toggle('hidden', v !== viewName);
      var tab = document.querySelector('.tab-btn[data-view="' + v + '"]');
      if (tab) tab.classList.toggle('tab-active', v === viewName);
    });

    // v6 — submenu «Mais»: fecha ao navegar e reflete o estado ativo quando
    // a vista atual vive dentro dele (Caixa Físico/Relatórios/Compras/Definições).
    closeTabSubmenu();
    var moreTab = document.getElementById('tab-more-btn');
    if (moreTab) moreTab.classList.toggle('tab-active', App.MORE_TAB_VIEWS.indexOf(viewName) !== -1);

    if (viewName === 'pdv' && window.PDV) window.PDV.onShow();
    if (viewName === 'products' && window.Products) window.Products.onShow();
    if (viewName === 'register' && window.Register) window.Register.onShow();
    if (viewName === 'customers' && window.Customers) window.Customers.onShow();
    // v4 — vista Compras e Fornecedores
    if (viewName === 'purchases' && window.Purchases) window.Purchases.onShow();
    // v5 — vista Entregas
    if (viewName === 'deliveries' && window.Deliveries) window.Deliveries.onShow();
    if (viewName === 'reports' && window.Reports) window.Reports.onShow();
    if (viewName === 'settings' && window.Settings) window.Settings.onShow();

    // v1.9 (F3) — badge de stock mínimo atualiza a cada navegação (barato:
    // leitura local; o toast sonoro só acontece no login, não aqui).
    App.refreshStockAlert(false);

    window.scrollTo(0, 0);
  };

  /**
   * v1.9 (F3) — alertas proativos de stock mínimo: produtos com
   * minStockThreshold > 0 e stockQuantity <= threshold. Atualiza o badge
   * no separador «Produtos» e, opcionalmente (comToast), avisa por toast —
   * pensado para o arranque de sessão: o gerente abre o app e JÁ sabe.
   * @returns {Promise<Array>} lista de produtos abaixo do mínimo
   */
  App.refreshStockAlert = function (withToast) {
    if (!window.db || !window.db.products) return Promise.resolve([]);
    return window.db.products.toArray().then(function (products) {
      var low = products.filter(function (p) {
        var min = Number(p.minStockThreshold);
        return min > 0 && Number(p.stockQuantity) <= min;
      });
      var badge = document.getElementById('products-stock-badge');
      if (badge) {
        if (low.length > 0) {
          badge.textContent = String(low.length);
          badge.hidden = false;
        } else {
          badge.hidden = true;
        }
      }
      if (withToast && low.length > 0) {
        App.toast(App.tf('stock.low_alert', low.length), 'warning');
      }
      return low;
    }).catch(function (err) {
      console.warn('refreshStockAlert falhou (inofensivo).', err);
      return [];
    });
  };

  // -----------------------------------------------------------------------
  // v1.10 (F2) — Trilha de inventário
  // -----------------------------------------------------------------------

  /** Rótulos dos tipos de movimento para a UI do histórico. */
  App.STOCK_MOVEMENT_LABELS = {
    sale: 'Venda',
    purchase: 'Compra',
    return: 'Devolução',
    storno: 'Cancelamento de venda',
    adjust: 'Ajuste rápido',
    edit: 'Edição de produto',
    initial: 'Entrada inicial'
  };

  /**
   * v1.10 (F2) — constrói o registo de trilha de UM movimento de stock.
   * PURE — testável fora do browser. Gravar é responsabilidade do chamador
   * (sempre DENTRO da mesma transação que muda products, senão não vale nada).
   * @param {number} productId
   * @param {string} type chave de App.STOCK_MOVEMENT_LABELS
   * @param {number} delta variação aplicada (+entra/−sai)
   * @param {number} resultingStock saldo do produto APÓS aplicar o delta
   * @param {Object} [opts] {refType, refId, userName, note}
   * @returns {Object|null} movimento ou null quando delta 0 (não há ruído)
   */
  App.buildStockMovement = function (productId, type, delta, resultingStock, opts) {
    delta = Number(delta) || 0;
    if (!productId || !delta || !App.STOCK_MOVEMENT_LABELS[type]) return null;
    opts = opts || {};
    return {
      productId: productId,
      type: type,
      delta: delta,
      resultingStock: Number(resultingStock) || 0,
      refType: opts.refType || null,
      refId: opts.refId != null ? opts.refId : null,
      userName: opts.userName || null,
      note: opts.note || null,
      createdAt: new Date().toISOString()
    };
  };

  // -----------------------------------------------------------------------
  // Register-session helpers shared across modules
  // -----------------------------------------------------------------------
  App.getOpenSession = function () {
    return window.db.registerSessions.where('status').equals('open').first();
  };

  App.refreshRegisterBadge = function () {
    return App.getOpenSession().then(function (session) {
      App.state.activeRegisterSession = session || null;
      var badge = document.getElementById('register-status-badge');
      if (!badge) return session;
      if (session) {
        badge.textContent = 'Aberto';
        badge.className = 'badge badge-open';
      } else {
        badge.textContent = 'Fechado';
        badge.className = 'badge badge-closed';
      }
      return session;
    });
  };

  // -----------------------------------------------------------------------
  // Init Boot
  // -----------------------------------------------------------------------
 function boot() {
    // v1.12 — Crash reporter: captura erros globalmente e envia quando online
    if (window.CrashReporter && typeof window.CrashReporter.init === 'function') {
      window.CrashReporter.init({
        enabled: true,
        // Endpoint para envio de crash reports (configurar apos deploy)
        // endpoint: 'https://api.nexfatura.com/crashes',
        endpoint: null, // desabilitado ate configurar endpoint
      });
    }

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      // O botão «Mais» não tem data-view — abre o submenu (ver initTabSubmenu).
      if (!btn.getAttribute('data-view')) return;
      btn.addEventListener('click', function () {
        App.navigate(btn.getAttribute('data-view'));
      });
    });
    initTabSubmenu();

    window.dbReady.then(function () {
      // v1.11 — Aplicar tema salvo ANTES de renderizar UI (evita flash)
      var chain = Promise.resolve();
      if (window.Settings && typeof window.Settings.applySavedTheme === 'function') {
        chain = window.Settings.applySavedTheme();
      }
      // v1.11 — Sincronizar lockout de segurança (localStorage ↔ IndexedDB)
      if (window.Security && typeof window.Security.syncLockoutState === 'function') {
        chain = chain.then(function () { return window.Security.syncLockoutState(); });
      }
      // v1.11 — Inicializar i18n com lingua guardada
      chain = chain.then(function () {
        return window.getSettings().then(function (s) {
          var lang = s.language || 'pt-AO';
          if (window.i18n) return window.i18n.init(lang);
        });
      });
      return chain.then(function () {
        return App.refreshRegisterBadge();
      });
    }).then(function () {
      if (window.PDV) window.PDV.init();
      if (window.Products) window.Products.init();
      if (window.Register) window.Register.init();
      if (window.Customers) window.Customers.init();
      // v4 — módulo de Compras e Fornecedores
      if (window.Purchases) window.Purchases.init();
      // v5 — módulo de Entregas
      if (window.Deliveries) window.Deliveries.init();
      if (window.Reports) window.Reports.init();
      if (window.Settings) window.Settings.init();

      // Inicializa a verificação/exibição da tela de Onboarding
      initOnboarding();

      // v3 — Controlo de acesso: mostra o ecrã de bloqueio antes de qualquer uso.
      if (window.Auth) {
        window.Auth.init();
        window.Auth.applyRoleUI();
      }

      App.navigate('pdv');
      var lastCheck = Number(localStorage.getItem('nexfatura_update_last_check') || 0);
      if (App.getAutoUpdateCheck() && Date.now() - lastCheck >= App.updateConfig.checkIntervalMs) {
        setTimeout(function () {
          App.checkForUpdates(false).catch(function () {});
          localStorage.setItem('nexfatura_update_last_check', String(Date.now()));
        }, 3000);
      }

      // v3 — Backup automático diário (verificado alguns segundos após o arranque).
      setTimeout(function () {
        if (window.Settings && typeof window.Settings.runAutoBackupIfNeeded === 'function') {
          window.Settings.runAutoBackupIfNeeded().catch(function (err) { console.warn('Auto-backup:', err); });
        }
      }, 5000);
    }).catch(function (err) {
      console.error(err);
      App.toast(App.t('app.boot_error'), 'error');
    }).finally(function () {
      // Esconde a tela de carregamento após a inicialização dos módulos
      hideSplashScreen();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.App = App;

  // -----------------------------------------------------------------------
  // Service Worker — Registo para PWA / Cache offline
  // -----------------------------------------------------------------------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        console.log('[App] SW registado:', reg.scope);
      }).catch(function (err) {
        console.warn('[App] Falha ao registar SW:', err);
      });
    });
  }
})(window);
