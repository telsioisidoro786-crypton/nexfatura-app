/**
 * register.js — Mini-PDV Offline
 * Caixa e Movimentações: abertura de caixa, sangria, suprimento e
 * fecho cego de caixa (blind close with expected vs actual reconciliation).
 */
(function (window) {
  'use strict';

  var Register = {};
  var els = {};
  var currentSession = null;

  Register.init = function () {
    cacheEls();
    bindEvents();
    refresh();
  };

  Register.onShow = function () {
    refresh();
  };

  function cacheEls() {
    els.closedView = document.getElementById('register-closed-view');
    els.openView = document.getElementById('register-open-view');

    els.openingFloatInput = document.getElementById('register-opening-float-input');
    els.openBtn = document.getElementById('register-open-btn');

    els.sessionOpenedAt = document.getElementById('register-session-opened-at');
    els.sessionFloat = document.getElementById('register-session-float');
    els.sessionCashSales = document.getElementById('register-session-cash-sales');
    els.sessionExpected = document.getElementById('register-session-expected');
    els.movementsList = document.getElementById('register-movements-list');
    els.sangriaBtn = document.getElementById('register-sangria-btn');
    els.suprimentoBtn = document.getElementById('register-suprimento-btn');
    els.closeBtn = document.getElementById('register-close-btn');

    els.movementModal = document.getElementById('register-movement-modal');
    els.movementTitle = document.getElementById('register-movement-title');
    els.movementForm = document.getElementById('register-movement-form');
    els.movementAmount = document.getElementById('register-movement-amount');
    els.movementReason = document.getElementById('register-movement-reason');
    els.movementCloseBtn = document.getElementById('register-movement-close-btn');

    els.closeModal = document.getElementById('register-close-modal');
    els.closeExpectedDisplay = document.getElementById('register-close-expected-display');
    els.closeActualInput = document.getElementById('register-close-actual-input');
    els.closeDiffRow = document.getElementById('register-close-diff-row');
    els.closeDiffDisplay = document.getElementById('register-close-diff-display');
    els.closeConfirmBtn = document.getElementById('register-close-confirm-btn');
    els.closeCancelBtn = document.getElementById('register-close-cancel-btn');

    // v3 — Relatório Z do fecho de caixa
    els.zModal = document.getElementById('z-report-modal');
    els.zContent = document.getElementById('z-report-content');
    els.zPrintBtn = document.getElementById('z-report-print-btn');
    els.zCloseBtn = document.getElementById('z-report-close-btn');
  }

  function bindEvents() {
    els.openBtn.addEventListener('click', onOpenRegister);
    els.sangriaBtn.addEventListener('click', function () { openMovementModal('sangria'); });
    els.suprimentoBtn.addEventListener('click', function () { openMovementModal('suprimento'); });
    els.movementCloseBtn.addEventListener('click', closeMovementModal);
    els.movementModal.addEventListener('click', function (e) { if (e.target === els.movementModal) closeMovementModal(); });
    els.movementForm.addEventListener('submit', onSubmitMovement);

    els.closeBtn.addEventListener('click', openCloseModal);
    els.closeCancelBtn.addEventListener('click', closeCloseModal);
    els.closeModal.addEventListener('click', function (e) { if (e.target === els.closeModal) closeCloseModal(); });
    els.closeActualInput.addEventListener('input', renderCloseDiff);
    els.closeConfirmBtn.addEventListener('click', onConfirmClose);

    // v3 — Relatório Z
    els.zCloseBtn.addEventListener('click', closeZReport);
    els.zModal.addEventListener('click', function (e) { if (e.target === els.zModal) closeZReport(); });
    els.zPrintBtn.addEventListener('click', printZReport);
  }

  // -----------------------------------------------------------------------
  // Refresh
  // -----------------------------------------------------------------------
  function refresh() {
    return App.getOpenSession().then(function (session) {
      currentSession = session || null;
      App.state.activeRegisterSession = currentSession;
      els.closedView.classList.toggle('hidden', !!currentSession);
      els.openView.classList.toggle('hidden', !currentSession);
      if (currentSession) return renderOpenView();
    }).then(function () {
      App.refreshRegisterBadge();
    });
  }

  function getSessionMovements() {
    return window.db.registerMovements.where('sessionId').equals(currentSession.id).toArray();
  }

  function getSessionCashSalesTotal() {
    return window.db.sales
      .where('registerSessionId').equals(currentSession.id)
      .and(function (s) { return s.status === 'completed' && s.paymentMethod === 'Dinheiro'; })
      .toArray()
      .then(function (sales) {
        return sales.reduce(function (sum, s) { return sum + s.total; }, 0);
      });
  }

  function computeExpectedCash() {
    return getSessionMovements().then(function (movements) {
      var sangriaTotal = movements.filter(function (m) { return m.type === 'sangria'; }).reduce(function (s, m) { return s + m.amount; }, 0);
      var suprimentoTotal = movements.filter(function (m) { return m.type === 'suprimento'; }).reduce(function (s, m) { return s + m.amount; }, 0);
      // v3 — recebimentos de fiado em dinheiro também entram no caixa físico.
      var recebimentoTotal = movements.filter(function (m) { return m.type === 'recebimento'; }).reduce(function (s, m) { return s + m.amount; }, 0);
      // v4 — devoluções a clientes e compras pagas em dinheiro saem do caixa físico.
      var devolucaoTotal = movements.filter(function (m) { return m.type === 'devolucao'; }).reduce(function (s, m) { return s + m.amount; }, 0);
      var compraTotal = movements.filter(function (m) { return m.type === 'compra'; }).reduce(function (s, m) { return s + m.amount; }, 0);
      return getSessionCashSalesTotal().then(function (cashSales) {
        var expected = currentSession.openingFloat + cashSales + suprimentoTotal + recebimentoTotal - sangriaTotal - devolucaoTotal - compraTotal;
        return {
          expected: expected, cashSales: cashSales,
          sangriaTotal: sangriaTotal, suprimentoTotal: suprimentoTotal, recebimentoTotal: recebimentoTotal,
          devolucaoTotal: devolucaoTotal, compraTotal: compraTotal,
          movements: movements
        };
      });
    });
  }

  /** v3 — nome do operador autenticado (para auditoria). */
  function operatorName() {
    return (window.App && window.App.state.currentUser)
      ? window.App.state.currentUser.username : null;
  }

  function renderOpenView() {
    els.sessionOpenedAt.textContent = App.formatDateTime(currentSession.openedAt);
    els.sessionFloat.textContent = App.formatKz(currentSession.openingFloat);

    return computeExpectedCash().then(function (data) {
      els.sessionCashSales.textContent = App.formatKz(data.cashSales);
      els.sessionExpected.textContent = App.formatKz(data.expected);

      els.movementsList.innerHTML = '';
      if (data.movements.length === 0) {
        els.movementsList.innerHTML = '<div class="empty-hint">Nenhuma movimentação registada.</div>';
      } else {
        data.movements.slice().reverse().forEach(function (m) {
          var row = document.createElement('div');
          row.className = 'movement-row';
          // v3/v4 — inclui recebimento (fiado), devolução e compra a fornecedor.
          var labelMap = {
            sangria: 'Sangria',
            suprimento: 'Suprimento',
            recebimento: 'Recebimento fiado',
            devolucao: 'Devolução',
            compra: 'Compra fornecedor'
          };
          var label = labelMap[m.type] || m.type;
          // v4 — sangria, devolução e compra subtraem dinheiro ao caixa físico.
          var isNegative = m.type === 'sangria' || m.type === 'devolucao' || m.type === 'compra';
          var sign = isNegative ? '−' : '+';
          var amountCls = isNegative ? 'amount-negative' : 'amount-positive';
          row.innerHTML =
            '<div>' +
            '<div class="movement-row-label">' + label + '</div>' +
            '<div class="movement-row-reason">' + escapeHtml(m.reason || '—') + '</div>' +
            '<div class="movement-row-date">' + App.formatDateTime(m.createdAt) +
            (m.userName ? ' · ' + escapeHtml(m.userName) : '') + '</div>' +
            '</div>' +
            '<div class="movement-row-amount ' + amountCls + '">' + sign + ' ' + App.formatKz(m.amount) + '</div>';
          els.movementsList.appendChild(row);
        });
      }
    });
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  // -----------------------------------------------------------------------
  // Abertura de Caixa
  // -----------------------------------------------------------------------
  function onOpenRegister() {
    var floatValue = App.parseCurrencyInput(els.openingFloatInput.value);
    if (isNaN(floatValue) || floatValue < 0) {
      App.toast('Indique um saldo inicial válido.', 'error');
      return;
    }
    window.db.registerSessions.add({
      status: 'open',
      openedAt: new Date().toISOString(),
      openedBy: operatorName(), // v3 — auditoria
      closedAt: null,
      closedBy: null,
      openingFloat: floatValue,
      expectedCash: null,
      actualCash: null,
      difference: null,
      closingNotes: ''
    }).then(function () {
      els.openingFloatInput.value = '';
      App.toast('Caixa aberto com sucesso.', 'success');
      refresh();
    }).catch(function (err) {
      console.error(err);
      App.toast('Erro ao abrir o caixa.', 'error');
    });
  }

  // -----------------------------------------------------------------------
  // Sangria / Suprimento
  // -----------------------------------------------------------------------
  var pendingMovementType = null;

  function openMovementModal(type) {
    pendingMovementType = type;
    els.movementTitle.textContent = type === 'sangria' ? 'Sangria (Retirada de Dinheiro)' : 'Suprimento (Reforço de Troco)';
    els.movementAmount.value = '';
    els.movementReason.value = '';
    els.movementModal.classList.remove('hidden');
    requestAnimationFrame(function () { els.movementModal.classList.add('modal-visible'); });
  }

  function closeMovementModal() {
    els.movementModal.classList.remove('modal-visible');
    setTimeout(function () { els.movementModal.classList.add('hidden'); }, 200);
  }

  function onSubmitMovement(e) {
    e.preventDefault();
    var amount = App.parseCurrencyInput(els.movementAmount.value);
    var reason = els.movementReason.value.trim();
    if (isNaN(amount) || amount <= 0) {
      App.toast('Indique um valor válido.', 'error');
      return;
    }
    if (!reason) {
      App.toast('Indique o motivo do movimento.', 'error');
      return;
    }
    window.db.registerMovements.add({
      sessionId: currentSession.id,
      type: pendingMovementType,
      amount: amount,
      reason: reason,
      userName: operatorName(), // v3 — auditoria
      createdAt: new Date().toISOString()
    }).then(function () {
      App.toast('Movimento registado.', 'success');
      closeMovementModal();
      refresh();
    }).catch(function (err) {
      console.error(err);
      App.toast('Erro ao registar movimento.', 'error');
    });
  }

  // -----------------------------------------------------------------------
  // Fecho Cego de Caixa
  // -----------------------------------------------------------------------
  var expectedCashCache = 0;

  function openCloseModal() {
    els.closeActualInput.value = '';
    els.closeDiffRow.classList.add('hidden');
    computeExpectedCash().then(function (data) {
      expectedCashCache = data.expected;
      els.closeExpectedDisplay.textContent = App.formatKz(data.expected);
      els.closeModal.classList.remove('hidden');
      requestAnimationFrame(function () { els.closeModal.classList.add('modal-visible'); });
    });
  }

  function closeCloseModal() {
    els.closeModal.classList.remove('modal-visible');
    setTimeout(function () { els.closeModal.classList.add('hidden'); }, 200);
  }

  function renderCloseDiff() {
    var actual = App.parseCurrencyInput(els.closeActualInput.value);
    var diff = actual - expectedCashCache;
    els.closeDiffRow.classList.remove('hidden');
    var label = diff === 0 ? 'Exato' : (diff > 0 ? 'Sobra' : 'Quebra');
    els.closeDiffDisplay.textContent = label + ': ' + App.formatKz(Math.abs(diff));
    els.closeDiffDisplay.className = 'close-diff-display ' + (diff === 0 ? 'diff-zero' : (diff > 0 ? 'diff-positive' : 'diff-negative'));
  }

  function onConfirmClose() {
    var actual = App.parseCurrencyInput(els.closeActualInput.value);
    if (els.closeActualInput.value.trim() === '' || isNaN(actual)) {
      App.toast('Indique o valor contado em caixa.', 'error');
      return;
    }
    var diff = actual - expectedCashCache;

    App.confirm('Confirmar o fecho de caixa? Esta ação não pode ser desfeita.', { confirmText: 'Fechar Caixa' })
      .then(function (ok) {
        if (!ok) return;
        // v3 — guarda os dados da sessão antes do fecho para o Relatório Z.
        var closedSession = currentSession;
        var summaryPromise = computeExpectedCash();
        return Promise.all([summaryPromise, getSessionMethodTotals()]).then(function (results) {
          var cashData = results[0];
          var methodTotals = results[1];
          return window.db.registerSessions.update(currentSession.id, {
            status: 'closed',
            closedAt: new Date().toISOString(),
            closedBy: operatorName(), // v3 — auditoria
            expectedCash: expectedCashCache,
            actualCash: actual,
            difference: diff
          }).then(function () {
            App.toast('Caixa fechado. ' + (diff === 0 ? 'Valores conferem.' : (diff > 0 ? 'Sobra de ' : 'Quebra de ') + App.formatKz(Math.abs(diff))), diff < 0 ? 'error' : 'success');
            closeCloseModal();
            refresh();
            // v3 — apresenta o Relatório Z com o resumo completo da sessão.
            openZReport(closedSession, cashData, methodTotals, diff, actual);
          });
        });
      })
      .catch(function (err) {
        console.error(err);
        App.toast('Erro ao fechar o caixa.', 'error');
      });
  }

  // -----------------------------------------------------------------------
  // v3 — Relatório Z (resumo impresso do fecho de caixa)
  // -----------------------------------------------------------------------
  var lastZText = null;
  var lastZSettings = null;

  /** Totais de vendas da sessão agrupados por método de pagamento.
   *  v4 — devolve também o total de descontos concedidos. */
  function getSessionMethodTotals() {
    return window.db.sales
      .where('registerSessionId').equals(currentSession.id)
      .and(function (s) { return s.status === 'completed'; })
      .toArray()
      .then(function (sales) {
        var totals = {};
        var discountTotal = 0;
        sales.forEach(function (s) {
          if (!totals[s.paymentMethod]) totals[s.paymentMethod] = { count: 0, total: 0 };
          totals[s.paymentMethod].count += 1;
          totals[s.paymentMethod].total += s.total;
          discountTotal += (s.discount || 0);
        });
        return { totals: totals, discountTotal: discountTotal };
      });
  }

  function buildZReportText(session, cashData, methodTotals, diff, actual) {
    var cols = (window.Printer && window.Printer.columnsForPaperWidth)
      ? window.Printer.columnsForPaperWidth(lastZSettings ? lastZSettings.paperWidth : '58')
      : 32;
    function rule(ch) { return new Array(cols + 1).join(ch || '='); }
    function line(label, value) {
      var pad = Math.max(1, cols - label.length - value.length);
      return label + new Array(pad + 1).join(' ') + value;
    }
    function centered(text) {
      text = String(text || '');
      if (text.length >= cols) return text;
      var p = Math.floor((cols - text.length) / 2);
      return new Array(p + 1).join(' ') + text;
    }

    var m = (methodTotals && methodTotals.totals) ? methodTotals.totals : (methodTotals || {});
    var discountTotal = (methodTotals && methodTotals.discountTotal) || 0;
    function mt(name) { return m[name] ? m[name].total : 0; }
    var grand = Object.keys(m).reduce(function (s, k) { return s + m[k].total; }, 0);

    var lines = [];
    lines.push(rule());
    lines.push(centered('FECHO DE CAIXA — Z'));
    if (lastZSettings && lastZSettings.companyName) lines.push(centered(lastZSettings.companyName));
    lines.push(rule());
    lines.push('Sessão #' + session.id);
    lines.push('Abertura: ' + App.formatDateTime(session.openedAt));
    lines.push('Fecho:    ' + App.formatDateTime(new Date().toISOString()));
    if (session.openedBy) lines.push('Aberto por: ' + session.openedBy);
    if (operatorName()) lines.push('Fechado por: ' + operatorName());
    lines.push(rule('-'));
    lines.push(line('Saldo inicial:', App.formatKz(session.openingFloat)));
    lines.push(line('Vendas Dinheiro:', App.formatKz(mt('Dinheiro'))));
    lines.push(line('Multicaixa (TPA):', App.formatKz(mt('Multicaixa (TPA)'))));
    lines.push(line('Express/Transf.:', App.formatKz(mt('Express / Transferência'))));
    lines.push(line('Fiado (Cliente):', App.formatKz(mt('Fiado (Cliente)'))));
    lines.push(line('TOTAL VENDIDO:', App.formatKz(grand)));
    if (discountTotal > 0) lines.push(line('Descontos:', '-' + App.formatKz(discountTotal)));
    lines.push(rule('-'));
    lines.push(line('Receb. fiado:', '+' + App.formatKz(cashData.recebimentoTotal)));
    lines.push(line('Suprimentos:', '+' + App.formatKz(cashData.suprimentoTotal)));
    lines.push(line('Sangrias:', '-' + App.formatKz(cashData.sangriaTotal)));
    if (cashData.devolucaoTotal > 0) lines.push(line('Devoluções:', '-' + App.formatKz(cashData.devolucaoTotal)));
    if (cashData.compraTotal > 0) lines.push(line('Compras:', '-' + App.formatKz(cashData.compraTotal)));
    lines.push(rule('-'));
    lines.push(line('ESPERADO EM CAIXA:', App.formatKz(cashData.expected)));
    lines.push(line('Contado:', App.formatKz(actual)));
    lines.push(line(diff === 0 ? 'Diferenca:' : (diff > 0 ? 'Sobra:' : 'Quebra:'), App.formatKz(Math.abs(diff))));
    lines.push(rule());
    lines.push(centered('(sem validade fiscal)'));
    return lines.join('\n');
  }

  function openZReport(session, cashData, methodTotals, diff, actual) {
    window.getSettings().then(function (settings) {
      lastZSettings = settings;
      lastZText = buildZReportText(session, cashData, methodTotals, diff, actual);
      els.zContent.textContent = lastZText;
      els.zModal.classList.remove('hidden');
      requestAnimationFrame(function () { els.zModal.classList.add('modal-visible'); });
    }).catch(function (err) {
      console.error(err);
      App.toast('Fecho concluído, mas falhou gerar o Relatório Z.', 'error');
    });
  }

  function closeZReport() {
    els.zModal.classList.remove('modal-visible');
    setTimeout(function () { els.zModal.classList.add('hidden'); }, 200);
  }

  function printZReport() {
    if (!lastZText) return;
    var settings = lastZSettings || {};
    var printerPromise = settings.defaultPrinterId
      ? window.db.printers.get(settings.defaultPrinterId)
      : Promise.resolve(null);
    printerPromise.then(function (printer) {
      App.toast(printer ? 'A enviar para ' + printer.name + '…' : 'Sem impressora padrão — a abrir impressão do sistema…', 'info');
      return window.Printer.print(printer, lastZText, { logoDataUrl: settings.companyLogo, paperWidth: settings.paperWidth });
    }).then(function () {
      App.toast('Relatório Z enviado para impressão.', 'success');
    }).catch(function (err) {
      console.error(err);
      App.toast('Falha ao imprimir o Relatório Z.', 'error');
    });
  }

  window.Register = Register;
})(window);
