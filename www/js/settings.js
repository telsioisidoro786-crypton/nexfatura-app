/**
 * settings.js — Mini-PDV Offline
 * Definições: dados da empresa (nome + logótipo, usados no recibo) e
 * gestão de impressoras térmicas (emparelhamento Bluetooth / USB).
 */
(function (window) {
  'use strict';

  var Settings = {};
  var els = {};
  var currentSettings = null;
  var allPrinters = [];
  var pendingLogoDataUrl = undefined; // undefined = sem alteração; null = remover

  Settings.init = function () {
    cacheEls();
    bindEvents();
    refresh();
  };

  Settings.onShow = function () {
    refresh();
  };

  function cacheEls() {
    els.form = document.getElementById('settings-company-form');
    els.nameInput = document.getElementById('settings-company-name');
    els.nifInput = document.getElementById('settings-company-nif');
    els.addressInput = document.getElementById('settings-company-address');
    els.phoneInput = document.getElementById('settings-company-phone');
    els.footerInput = document.getElementById('settings-receipt-footer');
    els.logoInput = document.getElementById('settings-logo-input');
    els.logoPreviewWrap = document.getElementById('settings-logo-preview-wrap');
    els.logoPreview = document.getElementById('settings-logo-preview');
    els.logoRemoveBtn = document.getElementById('settings-logo-remove-btn');
    els.logoPlaceholder = document.getElementById('settings-logo-placeholder');

    els.expressInput = document.getElementById('settings-payment-express');
    els.ibanInput = document.getElementById('settings-payment-iban');
    els.bankNameInput = document.getElementById('settings-payment-bank-name');
    els.accountHolderInput = document.getElementById('settings-payment-account-holder');

    els.paperWidthRadios = document.querySelectorAll('input[name="settings-paper-width"]');

    els.saveBtn = document.getElementById('settings-save-btn');

    els.printersList = document.getElementById('settings-printers-list');
    els.printersEmpty = document.getElementById('settings-printers-empty');
    els.addPrinterBtn = document.getElementById('settings-add-printer-btn');

    els.exportBackupBtn = document.getElementById('settings-export-backup-btn');
    els.importBackupBtn = document.getElementById('settings-import-backup-btn');
    els.importBackupInput = document.getElementById('settings-import-backup-input');
    els.updateCheckBtn = document.getElementById('settings-check-updates-btn');
    els.autoUpdateToggle = document.getElementById('settings-auto-update-toggle');

    // v1.7 — diagnóstico
    els.errorLogStatus = document.getElementById('settings-errorlog-status');
    els.exportErrorLogBtn = document.getElementById('settings-export-errorlog-btn');
    els.clearErrorLogBtn = document.getElementById('settings-clear-errorlog-btn');

    // v3 — backup automático diário
    els.autoBackupToggle = document.getElementById('settings-auto-backup-toggle');
    els.autoBackupStatus = document.getElementById('settings-auto-backup-status');
  els.backupShareStatus = document.getElementById('settings-backup-share-status'); // v1.4.1

    els.addModal = document.getElementById('printer-add-modal');
    els.addModalCloseBtn = document.getElementById('printer-add-modal-close-btn');
    els.chooseStep = document.getElementById('printer-add-choose-step');
    els.chooseBluetoothBtn = document.getElementById('printer-add-choose-bluetooth');
    els.chooseUsbBtn = document.getElementById('printer-add-choose-usb');
    els.scanningStep = document.getElementById('printer-add-scanning-step');
    els.devicesStep = document.getElementById('printer-add-devices-step');
    els.devicesList = document.getElementById('printer-add-devices-list');
    els.nameStep = document.getElementById('printer-add-name-step');
    els.nameInput2 = document.getElementById('printer-add-name-input');
    els.nameConfirmBtn = document.getElementById('printer-add-name-confirm-btn');
  }

  function bindEvents() {
    els.form.addEventListener('submit', onSaveCompany);
    els.logoInput.addEventListener('change', onLogoSelected);
    els.logoRemoveBtn.addEventListener('click', function () {
      pendingLogoDataUrl = null;
      renderLogoPreview(null);
    });

    els.addPrinterBtn.addEventListener('click', openAddPrinterModal);
    els.addModalCloseBtn.addEventListener('click', closeAddPrinterModal);
    els.addModal.addEventListener('click', function (e) { if (e.target === els.addModal) closeAddPrinterModal(); });
    els.chooseBluetoothBtn.addEventListener('click', function () { startScan('bluetooth'); });
    els.chooseUsbBtn.addEventListener('click', function () { startScan('usb'); });
    els.nameConfirmBtn.addEventListener('click', confirmAddPrinter);

    els.exportBackupBtn.addEventListener('click', onExportBackup);
    els.importBackupBtn.addEventListener('click', function () { els.importBackupInput.click(); });
    els.importBackupInput.addEventListener('change', onImportBackupFileSelected);
    els.updateCheckBtn.addEventListener('click', function () { App.checkForUpdates(true).catch(function () {}); });
    els.autoUpdateToggle.addEventListener('change', function () {
      App.setAutoUpdateCheck(els.autoUpdateToggle.checked);
      App.toast(els.autoUpdateToggle.checked ? 'Verificação automática ativada.' : 'Verificação automática desativada.', 'info');
    });

    // v1.7 — diagnóstico: exportar/limpar log de erros
    if (els.exportErrorLogBtn) {
      els.exportErrorLogBtn.addEventListener('click', onExportErrorLog);
    }
    if (els.clearErrorLogBtn) {
      els.clearErrorLogBtn.addEventListener('click', function () {
        App.confirm('Limpar o registo de erros local? O histórico de diagnóstico será perdido.', { dangerous: true, confirmText: 'Limpar' })
          .then(function (ok) {
            if (!ok) return;
            App.clearErrorLog();
            renderErrorLogStatus();
            App.toast('Registo de erros limpo.', 'info');
          });
      });
    }

    // v3 — backup automático diário
    if (els.autoBackupToggle) {
      els.autoBackupToggle.addEventListener('change', function () {
        window.db.settings.update(1, { autoBackupEnabled: els.autoBackupToggle.checked })
          .then(function () {
            App.toast(els.autoBackupToggle.checked
              ? 'Backup automático diário ativado.'
              : 'Backup automático diário desativado.', 'info');
          })
          .catch(function (err) { console.error(err); });
      });
    }
  }

  // -----------------------------------------------------------------------
  // Dados da Empresa
  // -----------------------------------------------------------------------
  function refresh() {
    return Promise.all([
      window.getSettings(),
      window.db.printers.toArray()
    ]).then(function (results) {
      currentSettings = results[0];
      allPrinters = results[1];
      pendingLogoDataUrl = undefined;

      els.nameInput.value = currentSettings.companyName || '';
      els.nifInput.value = currentSettings.companyNIF || '';
      els.addressInput.value = currentSettings.companyAddress || '';
      els.phoneInput.value = currentSettings.companyPhone || '';
      els.footerInput.value = currentSettings.receiptFooter || '';
      renderLogoPreview(currentSettings.companyLogo || null);

      els.expressInput.value = currentSettings.paymentExpressNumber || '';
      els.ibanInput.value = currentSettings.paymentIBAN || '';
      els.bankNameInput.value = currentSettings.paymentBankName || '';
      els.accountHolderInput.value = currentSettings.paymentAccountHolder || '';

      var paperWidth = currentSettings.paperWidth || '58';
      els.paperWidthRadios.forEach(function (r) { r.checked = (r.value === paperWidth); });
      els.autoUpdateToggle.checked = App.getAutoUpdateCheck();
      document.getElementById('settings-current-version').textContent = App.updateConfig.version;

      // v3 — estado do backup automático
      if (els.autoBackupToggle) {
        els.autoBackupToggle.checked = !!currentSettings.autoBackupEnabled;
        renderAutoBackupStatus(currentSettings.lastAutoBackupAt);
        renderBackupShareStatus(currentSettings.lastBackupSharedAt); // v1.4.1
      }

      renderErrorLogStatus(); // v1.7

      renderPrintersList();
    });
  }

  /** v3 — mostra quando correu o último backup automático. */
  function renderAutoBackupStatus(lastAt) {
    if (!els.autoBackupStatus) return;
    els.autoBackupStatus.style.color = '';
    if (!lastAt) {
      els.autoBackupStatus.textContent = 'Ainda não foi efetuado nenhum backup automático.';
    } else {
      var next = new Date(new Date(lastAt).getTime() + 24 * 60 * 60 * 1000);
      els.autoBackupStatus.textContent = 'Último: ' + App.formatDateTime(lastAt) + ' · Próximo: ' + App.formatDateTime(next.toISOString());
    }
  }

  /**
   * v1.4.1 — Estado do último backup enviado para FORA do telefone
   * (partilha por WhatsApp/e-mail/etc. via «Exportar Backup»).
   * O backup automático fica só no aparelho; se este se perder,
   * apenas os ficheiros partilhados servem de recuperação.
   * Aviso em vermelho quando nunca foi enviado ou já passaram 7+ dias.
   */
  var BACKUP_SHARE_WARN_MS = 7 * 24 * 60 * 60 * 1000;

  function renderBackupShareStatus(sharedAt) {
    if (!els.backupShareStatus) return;
    if (!sharedAt) {
      els.backupShareStatus.textContent = 'Aviso: ainda não enviou nenhum backup para fora do telefone.';
      els.backupShareStatus.style.color = 'var(--color-danger)';
      return;
    }
    var days = Math.floor((Date.now() - new Date(sharedAt).getTime()) / (24 * 60 * 60 * 1000));
    if (days >= 7) {
      els.backupShareStatus.textContent = 'Aviso: há ' + days + ' dias que não envia um backup para fora do telefone.';
      els.backupShareStatus.style.color = 'var(--color-danger)';
    } else {
      els.backupShareStatus.textContent = 'Último envio para fora do telefone: ' + App.formatDateTime(sharedAt) + '.';
      els.backupShareStatus.style.color = '';
    }
  }

  /**
   * v3 — Backup automático diário. Chamado pelo app.js alguns segundos após
   * o arranque. Grava um JSON completo da base de dados em
   * <armazenamento-da-app>/backups/ sem abrir a folha de partilha.
   * Devolve Promise<boolean> — true se gravou, false se não era necessário.
   */
  Settings.runAutoBackupIfNeeded = function () {
    return window.getSettings().then(function (s) {
      if (!s.autoBackupEnabled) return false;
      var last = s.lastAutoBackupAt ? new Date(s.lastAutoBackupAt).getTime() : 0;
      if (Date.now() - last < 24 * 60 * 60 * 1000) return false;
      return window.exportBackupData().then(function (backup) {
        var json = JSON.stringify(backup);
        var filename = 'nexfatura-auto-' + App.localDateStamp() + '.json';
        return App.saveFileSilent('backups', filename, json, 'application/json');
      }).then(function (saved) {
        // v7 — o carimbo só é atualizado quando a gravação teve um desfecho
        // conhecido: true (gravou) ou false (browser dev, nada a gravar —
        // atualiza para não repetir a tentativa a cada arranque).
        var atIso = new Date().toISOString();
        return window.db.settings.update(1, { lastAutoBackupAt: atIso })
          .then(function () {
            if (saved === true) App.toast('Backup automático diário efetuado.', 'info');
            renderAutoBackupStatus(atIso);
            return saved;
          });
      }).catch(function (err) {
        // v7 — falha REAL de escrita (armazenamento cheio, permissões…):
        // NÃO atualiza o carimbo — volta a tentar no próximo arranque — e
        // avisa em vez de fingir que gravou («Último: hoje» mentia).
        console.error('Backup automático falhou:', err);
        if (els.autoBackupStatus) {
          els.autoBackupStatus.textContent = 'Falhou o backup automático (' + (err && err.message ? err.message : 'erro') + '). Será tentado novamente no próximo arranque.';
          els.autoBackupStatus.style.color = 'var(--color-danger)';
        }
        App.toast('AVISO: backup automático falhou — os dados não foram salvaguardados hoje.', 'error');
        throw err; // propaga para o registo no arranque (app.js)
      });
    });
  };

  function renderLogoPreview(dataUrl) {
    if (dataUrl) {
      els.logoPreview.src = dataUrl;
      els.logoPreviewWrap.classList.remove('hidden');
      els.logoPlaceholder.classList.add('hidden');
    } else {
      els.logoPreviewWrap.classList.add('hidden');
      els.logoPlaceholder.classList.remove('hidden');
    }
  }

  function onLogoSelected(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      App.toast('Selecione um ficheiro de imagem válido.', 'error');
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        // Redimensiona para no máx. 300x300 (mantendo proporção) para manter
        // a base de dados local leve.
        var maxSize = 300;
        var scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        var w = Math.round(img.width * scale);
        var h = Math.round(img.height * scale);
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        pendingLogoDataUrl = canvas.toDataURL('image/png');
        renderLogoPreview(pendingLogoDataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function onSaveCompany(e) {
    e.preventDefault();
    var paperWidth = '58';
    els.paperWidthRadios.forEach(function (r) { if (r.checked) paperWidth = r.value; });

    var payload = {
      companyName: els.nameInput.value.trim() || 'Mini-PDV',
      companyNIF: els.nifInput.value.trim(),
      companyAddress: els.addressInput.value.trim(),
      companyPhone: els.phoneInput.value.trim(),
      receiptFooter: els.footerInput.value.trim() || 'Obrigado pela preferência! Guarde este talão.',
      paymentExpressNumber: els.expressInput.value.trim(),
      paymentIBAN: els.ibanInput.value.trim(),
      paymentBankName: els.bankNameInput.value.trim(),
      paymentAccountHolder: els.accountHolderInput.value.trim(),
      paperWidth: paperWidth
    };
    if (pendingLogoDataUrl !== undefined) {
      payload.companyLogo = pendingLogoDataUrl; // pode ser uma dataURL nova ou null (remover)
    }
    window.db.settings.update(1, payload).then(function () {
      App.toast('Definições guardadas.', 'success');
      pendingLogoDataUrl = undefined;
      refresh();
    }).catch(function (err) {
      console.error(err);
      App.toast('Erro ao guardar definições.', 'error');
    });
  }

  // -----------------------------------------------------------------------
  // v1.7 — Diagnóstico: log de erros persistente
  // -----------------------------------------------------------------------
  function renderErrorLogStatus() {
    if (!els.errorLogStatus) return;
    var entries = App.getErrorLog();
    if (entries.length === 0) {
      els.errorLogStatus.textContent = 'Sem erros registados. O registo guarda os últimos problemas para apoio técnico.';
      return;
    }
    var total = entries.reduce(function (sum, e) { return sum + (e.count || 1); }, 0);
    var lastAt = entries[entries.length - 1] && entries[entries.length - 1].at;
    els.errorLogStatus.textContent = entries.length + ' ocorrência(s) no registo (' + total + ' evento(s)). Última: ' +
      (lastAt ? App.formatDateTime(lastAt) : '?') + '.';
  }

  function onExportErrorLog() {
    var entries = App.getErrorLog();
    if (entries.length === 0) {
      App.toast('Sem erros registados — nada a exportar.', 'info');
      return;
    }
    var report = entries.map(function (e) {
      var head = '[' + e.at + '] ' + (e.kind || '?') + (e.count > 1 ? ' x' + e.count : '') +
        ' · v' + (e.version || '?') + ' · vista: ' + (e.view || '?') + ' · utilizador: ' + (e.user || '-');
      var detail = e.detail ? '\n' + String(e.detail).split('\n').map(function (l) { return '    ' + l; }).join('\n') : '';
      return head + '\n  ' + e.message + detail;
    }).join('\n\n');
    var filename = 'nexfatura-erros-' + App.localDateStamp() + '.txt';
    App.saveOrShareFile(filename, report, 'text/plain', 'Registo de erros NexFatura')
      .then(function () {
        App.toast('Registo de erros exportado.', 'success');
      })
      .catch(function (err) {
        console.error(err);
        App.toast('Erro ao exportar o registo.', 'error');
      });
  }

  // -----------------------------------------------------------------------
  // Impressoras
  // -----------------------------------------------------------------------
  function renderPrintersList() {
    els.printersList.innerHTML = '';
    els.printersEmpty.classList.toggle('hidden', allPrinters.length !== 0);

    allPrinters.forEach(function (p) {
      var row = document.createElement('div');
      row.className = 'printer-row';
      var typeLabel = p.type === 'bluetooth' ? 'Bluetooth' : 'USB';
      row.innerHTML =
        '<div class="printer-row-main">' +
        '<div class="printer-row-name">' + escapeHtml(p.name) +
        (p.isDefault ? ' <span class="tag-default">Padrão</span>' : '') + '</div>' +
        '<div class="printer-row-meta"><span class="tag-conn tag-conn-' + p.type + '">' + typeLabel + '</span></div>' +
        '</div>' +
        '<div class="printer-row-actions">' +
        '<button type="button" class="btn btn-outline btn-sm" data-action="test">Testar</button>' +
        (p.isDefault ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-action="default">Padrão</button>') +
        '<button type="button" class="qty-remove" data-action="remove" aria-label="Remover">✕</button>' +
        '</div>';

      row.querySelector('[data-action="test"]').addEventListener('click', function () { testPrint(p); });
      var defaultBtn = row.querySelector('[data-action="default"]');
      if (defaultBtn) defaultBtn.addEventListener('click', function () { setDefaultPrinter(p); });
      row.querySelector('[data-action="remove"]').addEventListener('click', function () { removePrinter(p); });

      els.printersList.appendChild(row);
    });
  }

  var escapeHtml = window.App.escapeHtml; // centralizado em app.js

  function testPrint(printer) {
    App.toast('A enviar impressão de teste…', 'info');
    var sample =
      '====================\n' +
      '   TESTE DE IMPRESSÃO\n' +
      '====================\n' +
      (currentSettings.companyName || 'Mini-PDV') + '\n' +
      'Impressora: ' + printer.name + '\n' +
      new Date().toLocaleString('pt-PT') + '\n' +
      '====================\n';
    window.Printer.print(printer, sample, { logoDataUrl: currentSettings.companyLogo, paperWidth: currentSettings.paperWidth })
      .then(function () { App.toast('Impressão enviada.', 'success'); })
      .catch(function (err) {
        console.error(err);
        App.toast('Falha ao imprimir: ' + describePrinterError(err), 'error');
      });
  }

  function setDefaultPrinter(printer) {
    var updates = allPrinters.map(function (p) {
      return window.db.printers.update(p.id, { isDefault: p.id === printer.id });
    });
    Promise.all(updates)
      .then(function () { return window.db.settings.update(1, { defaultPrinterId: printer.id }); })
      .then(function () {
        App.toast('Impressora padrão definida.', 'success');
        refresh();
      });
  }

  function removePrinter(printer) {
    App.confirm('Remover a impressora "' + printer.name + '"?', { dangerous: true, confirmText: 'Remover' })
      .then(function (ok) {
        if (!ok) return;
        return window.db.printers.delete(printer.id).then(function () {
          if (currentSettings.defaultPrinterId === printer.id) {
            return window.db.settings.update(1, { defaultPrinterId: null });
          }
        });
      })
      .then(function () { refresh(); })
      .catch(function (err) { console.error(err); App.toast('Erro ao remover impressora.', 'error'); });
  }

  function describePrinterError(err) {
    // v1.7 — delega no tradutor completo do Printer (watchdogs de
    // ligação/escrita e falha pós-retry), mantendo o fallback local.
    if (window.Printer && window.Printer.describeError) return window.Printer.describeError(err);
    var msg = (err && err.message) || String(err);
    if (msg.indexOf('BT_PERM_DENIED') !== -1) return 'Permissão de Bluetooth negada. Autorize "Dispositivos próximos" para a aplicação nas definições do Android.';
    if (msg.indexOf('NO_BLUETOOTH_API') !== -1) return 'Bluetooth indisponível neste dispositivo.';
    if (msg.indexOf('NO_USB_API') !== -1) return 'Impressão USB direta não suportada no aplicativo. Use uma impressora Bluetooth ou "Impressão do sistema".';
    return msg;
  }

  // -----------------------------------------------------------------------
  // Modal: adicionar impressora
  // -----------------------------------------------------------------------
  var pendingDevice = null;

  function openAddPrinterModal() {
    showStep('choose');
    els.addModal.classList.remove('hidden');
    requestAnimationFrame(function () { els.addModal.classList.add('modal-visible'); });
  }

  function closeAddPrinterModal() {
    els.addModal.classList.remove('modal-visible');
    setTimeout(function () { els.addModal.classList.add('hidden'); }, 200);
    pendingDevice = null;
  }

  function showStep(step) {
    els.chooseStep.classList.toggle('hidden', step !== 'choose');
    els.scanningStep.classList.toggle('hidden', step !== 'scanning');
    els.devicesStep.classList.toggle('hidden', step !== 'devices');
    els.nameStep.classList.toggle('hidden', step !== 'name');
  }

  function startScan(type) {
    showStep('scanning');
    var scanFn = type === 'bluetooth' ? window.Printer.scanBluetooth : window.Printer.scanUsb;
    scanFn()
      .then(function (devices) {
        if (!devices || devices.length === 0) {
          App.toast(type === 'bluetooth'
            ? 'Nenhuma impressora Bluetooth encontrada. Ligue-a e certifique-se de que está visível/emparelhada.'
            : 'Nenhum dispositivo USB encontrado.', 'error');
          showStep('choose');
          return;
        }
        renderDevicesList(devices, type);
        showStep('devices');
      })
      .catch(function (err) {
        console.error(err);
        App.toast(describePrinterError(err), 'error');
        showStep('choose');
      });
  }

  function renderDevicesList(devices, type) {
    els.devicesList.innerHTML = '';
    devices.forEach(function (d) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'device-pick-row';
      btn.innerHTML = '<span>' + escapeHtml(d.name) + '</span><span class="device-pick-arrow">›</span>';
      btn.addEventListener('click', function () {
        pendingDevice = d;
        pendingDevice.type = type;
        els.nameInput2.value = d.name;
        showStep('name');
      });
      els.devicesList.appendChild(btn);
    });
  }

  function confirmAddPrinter() {
    if (!pendingDevice) return;
    var name = els.nameInput2.value.trim() || pendingDevice.name;
    window.db.printers.add({
      name: name,
      type: pendingDevice.type,
      identifier: pendingDevice.identifier,
      isDefault: allPrinters.length === 0, // primeira impressora torna-se padrão automaticamente
      addedAt: new Date().toISOString()
    }).then(function (id) {
      if (allPrinters.length === 0) {
        return window.db.settings.update(1, { defaultPrinterId: id });
      }
    }).then(function () {
      App.toast('Impressora adicionada.', 'success');
      closeAddPrinterModal();
      refresh();
    }).catch(function (err) {
      console.error(err);
      App.toast('Erro ao guardar impressora.', 'error');
    });
  }

  // -----------------------------------------------------------------------
  // Cópia de Segurança (Backup / Restauro)
  // A gravação/partilha do ficheiro é feita pelo helper partilhado
  // App.saveOrShareFile (ver app.js), que trata da diferença entre correr
  // num browser normal e correr dentro do .apk empacotado com Cordova.
  // -----------------------------------------------------------------------
  function onExportBackup() {
    els.exportBackupBtn.disabled = true;
    window.exportBackupData().then(function (backup) {
      var json = JSON.stringify(backup, null, 2);
      var filename = 'minipdv-backup-' + App.localDateStamp() + '.json';
      return App.saveOrShareFile(filename, json, 'application/json', 'Backup do Mini-PDV Offline');
    }).then(function () {
      // v1.4.1 — regista quando o backup saiu do telefone, para o aviso de segurança.
      var sharedAt = new Date().toISOString();
      return window.db.settings.update(1, { lastBackupSharedAt: sharedAt }).then(function () {
        renderBackupShareStatus(sharedAt);
        App.toast('Backup exportado com sucesso.', 'success');
      });
    }).catch(function (err) {
      console.error(err);
      App.toast('Erro ao gerar o backup: ' + (err && err.message ? err.message : 'erro desconhecido'), 'error');
    }).finally(function () {
      els.exportBackupBtn.disabled = false;
    });
  }

  function onImportBackupFileSelected(e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    App.confirm(
      'Importar este ficheiro vai SUBSTITUIR todos os dados atuais (produtos, vendas, caixa, definições e impressoras) pelos dados do backup. Esta ação não pode ser desfeita. Continuar?',
      { dangerous: true, confirmText: 'Importar e Substituir' }
    ).then(function (ok) {
      if (!ok) return;
      var reader = new FileReader();
      reader.onload = function () {
        var backup;
        try {
          backup = JSON.parse(reader.result);
        } catch (err) {
          App.toast('Ficheiro inválido: não é um JSON válido.', 'error');
          return;
        }
        window.importBackupData(backup).then(function () {
          App.toast('Backup importado com sucesso. A recarregar a aplicação…', 'success');
          setTimeout(function () { window.location.reload(); }, 1200);
        }).catch(function (err) {
          console.error(err);
          App.toast('Erro ao importar backup: ' + err.message, 'error');
        });
      };
      reader.onerror = function () {
        App.toast('Erro ao ler o ficheiro.', 'error');
      };
      reader.readAsText(file);
    });
  }

  window.Settings = Settings;
})(window);
