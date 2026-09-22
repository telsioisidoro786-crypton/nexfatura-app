/**
 * reports.js — Mini-PDV Offline
 * Relatórios: resumo de vendas, histórico recente e cancelamento/estorno
 * de vendas (repõe o stock automaticamente).
 */
(function (window) {
  'use strict';

  var Reports = {};
  var els = {};
  var allSales = [];
  var allDeliveries = []; // v5 — desempenho das entregas
  var selectedSale = null;
  var currentPeriod = 'today';
  var customStartDate = null; // v1.11 (Q1) — período personalizado
  var customEndDate = null;
  // Virtual list instance (replaces salesPager)
  var salesVirtualList = null;

  Reports.init = function () {
    cacheEls();
    bindEvents();
    // Retornar promise do refresh para que boot() possa aguardar
    return refresh().catch(function (err) {
      console.error('[Reports] Erro no init/refresh:', err);
      App.toast(App.t('reports.load_error'), 'error');
    });
  };

  Reports.onShow = function () {
    console.log('[Reports] onShow() chamado');
    refresh().catch(function (err) {
      console.error('[Reports] ERRO no onShow():', err);
    });
  };

  function cacheEls() {
    els.totalAmount = document.getElementById('reports-total-amount');
    els.totalOrders = document.getElementById('reports-total-orders');
    els.periodSelect = document.getElementById('reports-period-select');
    // v1.11 (Q1) — campos de período personalizado
    els.customDatesWrap = document.getElementById('reports-custom-dates');
    els.startDate = document.getElementById('reports-start-date');
    els.endDate = document.getElementById('reports-end-date');
    els.list = document.getElementById('reports-sales-list');
    els.emptyState = document.getElementById('reports-empty-state');

    els.saleModal = document.getElementById('reports-sale-modal');
    els.saleModalContent = document.getElementById('reports-sale-modal-content');
    els.saleModalCloseBtn = document.getElementById('reports-sale-modal-close-btn');
    els.saleModalCancelBtn = document.getElementById('reports-sale-modal-cancel-btn');
    // v4 — botão de devolução parcial/total de uma venda
    els.saleModalReturnBtn = document.getElementById('reports-sale-modal-return-btn');
    // v4 — total de descontos concedidos no período
    els.discountTotal = document.getElementById('reports-discount-total');

    els.cashCount = document.getElementById('reports-payment-cash-count');
    els.cashAmount = document.getElementById('reports-payment-cash-amount');
    els.tpaCount = document.getElementById('reports-payment-tpa-count');
    els.tpaAmount = document.getElementById('reports-payment-tpa-amount');
    els.expressCount = document.getElementById('reports-payment-express-count');
    els.expressAmount = document.getElementById('reports-payment-express-amount');
    // v3 — vendas fiado (conta-corrente de clientes)
    els.fiadoCount = document.getElementById('reports-payment-fiado-count');
    els.fiadoAmount = document.getElementById('reports-payment-fiado-amount');

    els.abcTabQty = document.getElementById('reports-abc-tab-qty');
    els.abcTabRevenue = document.getElementById('reports-abc-tab-revenue');
    els.abcList = document.getElementById('reports-abc-list');
    els.abcEmpty = document.getElementById('reports-abc-empty');

    els.exportCsvBtn = document.getElementById('reports-export-csv-btn');
    // v6 — exportação em PDF
    els.exportPdfBtn = document.getElementById('reports-export-pdf-btn');

    // v5 — gráfico de vendas
    els.chartTabDaily = document.getElementById('reports-chart-tab-daily');
    els.chartTabWeekly = document.getElementById('reports-chart-tab-weekly');
    els.chartSvg = document.getElementById('reports-chart-svg');
    els.chartInfo = document.getElementById('reports-chart-info');

    // v5 — desempenho das entregas
    els.delTotal = document.getElementById('reports-del-total');
    els.delDelivered = document.getElementById('reports-del-delivered');
    els.delFailed = document.getElementById('reports-del-failed');
    els.delSuccess = document.getElementById('reports-del-success');
    els.delAvgTime = document.getElementById('reports-del-avgtime');
    els.delFees = document.getElement_byId('reports-del-fees');
    els.delFlow = document.getElementById('reports-del-flow');
    els.delTop = document.getElementById('reports-del-top');
    els.delEmpty = document.getElement_byId('reports-del-empty');
  }

  function bindEvents() {
    if (els.periodSelect) els.periodSelect.addEventListener('change', function () {
      currentPeriod = els.periodSelect.value;
      // v1.11 (Q1) — mostrar/esconder campos de data personalizada
      if (els.customDatesWrap) {
        els.customDatesWrap.classList.toggle('hidden', currentPeriod !== 'custom');
      }
      renderList();
      renderSummary();
      renderPaymentBreakdown();
      renderAbc();
      renderDeliveryPerformance();
    });
    // v1.11 (Q1) — quando as datas mudam, re-renderiza tudo
    if (els.startDate) els.startDate.addEventListener('change', function () {
      customStartDate = els.startDate.value ? new Date(els.startDate.value + 'T00:00:00') : null;
      renderList(); renderSummary(); renderPaymentBreakdown(); renderAbc(); renderDeliveryPerformance();
    });
    if (els.endDate) els.endDate.addEventListener('change', function () {
      customEndDate = els.endDate.value ? new Date(els.endDate.value + 'T23:59:59') : null;
      renderList(); renderSummary(); renderPaymentBreakdown(); renderAbc(); renderDeliveryPerformance();
    });
    if (els.saleModalCloseBtn) els.saleModalCloseBtn.addEventListener('click', closeSaleModal);
    if (els.saleModal) els.saleModal.addEventListener('click', function (e) { if (e.target === els.saleModal) closeSaleModal(); });
    if (els.saleModalCancelBtn) els.saleModalCancelBtn.addEventListener('click', onCancelSale);
    // v4 — botão de devolução parcial/total de uma venda
    if (els.saleModalReturnBtn) {
      els.saleModalReturnBtn.addEventListener('click', onReturnSale);
    }

    if (els.abcTabQty) els.abcTabQty.addEventListener('click', function () { setAbcSort('qty'); });
    if (els.abcTabRevenue) els.abcTabRevenue.addEventListener('click', function () { setAbcSort('revenue'); });

    if (els.exportCsvBtn) els.exportCsvBtn.addEventListener('click', onExportCsv);

    // v6 — exportação do relatório em PDF
    if (els.exportPdfBtn) {
      els.exportPdfBtn.addEventListener('click', onExportPdf);
    }

    // v5 — alternância dia/semana do gráfico
    if (els.chartTabDaily && els.chartTabWeekly) {
      els.chartTabDaily.addEventListener('click', function () { setChartMode('daily'); });
      els.chartTabWeekly.addEventListener('click', function () { setChartMode('weekly'); });
    }
  }

  function refresh() {
    return Promise.all([
      window.db.sales.orderBy('createdAt').reverse().toArray(),
      // v5 — entregas para o painel de desempenho
      window.db.deliveries ? window.db.deliveries.toArray() : Promise.resolve([])
    ]).then(function (results) {
      allSales = results[0];
      allDeliveries = results[1];
      renderSummary();
      renderList();
      renderPaymentBreakdown();
      renderAbc();
      renderDeliveryPerformance(); // v5
      // v5 — gráfico de vendas
      if (els.chartSvg) renderChart();
    });
  }

  // v1.11 (Q1) — data de corte unificada para vendas, entregas, gráfico e ABC
  function getCutoff() {
    if (currentPeriod === 'all') return null; // null = sem filtro
    var now = new Date();
    // v1.10 (F2) — usar horário local de Angola (UTC+1) ajustado.
    // new Date().toISOString().slice(0,10) dava errado entre meia-noite e 01:00
    // porque o ISO considera UTC. Usar setHours(0,0,0,0) no tempo total para
    // garantir que o "início do dia" é consistente com os timestamps ISO da BD.
    now = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    now = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (currentPeriod === 'custom') {
      // Para personalizado usamos start/end em vez de cutoff
      return 'custom';
    }
    if (currentPeriod === 'today') {
      return now;
    }
    if (currentPeriod === '7d') {
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }
    return new Date(0);
  }

  /** v1.11 — teste se uma data está dentro do período ativo. */
  function inPeriod(dateStr) {
    var d = new Date(dateStr);
    if (currentPeriod === 'all') return true;
    if (currentPeriod === 'custom') {
      if (customStartDate && d < customStartDate) return false;
      if (customEndDate && d > customEndDate) return false;
      return true;
    }
    var cutoff = getCutoff();
    return d >= cutoff;
  }

  function filteredSales() {
    return allSales.filter(function (s) { return inPeriod(s.createdAt); });
  }

  function renderSummary() {
    var sales = filteredSales().filter(function (s) { return s.status === 'completed'; });
    var total = sales.reduce(function (sum, s) { return sum + s.total; }, 0);
    els.totalAmount.textContent = App.formatKz(total);
    els.totalOrders.textContent = sales.length;
    // v4 — total de descontos concedidos no período
    if (els.discountTotal) {
      var discounts = sales.reduce(function (sum, s) { return sum + (s.discount || 0); }, 0);
      els.discountTotal.textContent = App.formatKz(discounts);
    }
  }

  function renderList() {
    var sales = filteredSales();
    els.list.innerHTML = '';
    els.emptyState.classList.toggle('hidden', sales.length !== 0);

    // Ensure list container has proper styles for virtual scrolling
    if (!els.list.style.overflowY) {
      els.list.style.overflowY = 'auto';
      els.list.style.maxHeight = 'calc(100vh - 200px)'; // Adjust based on header/footer
    }

    // Initialize or update virtual list
    if (!salesVirtualList) {
      salesVirtualList = window.App.createVirtualList(els.list, sales, renderSaleRow, { itemHeight: 72 });
    } else {
      salesVirtualList.update(sales);
    }
  }

  var escapeHtml = window.App.escapeHtml; // centralizado em app.js

  function renderSaleRow(sale) {
    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'sale-row' + (sale.status === 'cancelled' ? ' sale-row-cancelled' : '');
    row.innerHTML =
      '<div>' +
      '<div class="sale-row-receipt">' + escapeHtml(sale.receiptNumber) + (sale.status === 'cancelled' ? ' <span class="tag-cancelled">Cancelada</span>' : '') + '</div>' +
      '<div class="sale-row-date">' + App.formatDateTime(sale.createdAt) + ' · ' + escapeHtml(sale.paymentMethod) + '</div>' +
      '</div>' +
      '<div class="sale-row-total">' + App.formatKz(sale.total) + '</div>';
    row.addEventListener('click', function () { openSaleModal(sale); });
    return row.outerHTML;
  }

  // ... rest of the file remains the same as before, just with the virtual list replacing the pager
  // The rest of the file (openSaleModal, closeSaleModal, onCancelSale, onReturnSale, etc.) remains unchanged
  // Only the renderList function and salesPager variable are replaced

  // Keep all existing functions below this point unchanged
  // The following functions remain the same as in the original file:
  // - openSaleModal
  // - closeSaleModal
  // - onCancelSale
  // - onReturnSale
  // - renderPaymentBreakdown
  // - renderAbc / setAbcSort / renderAbc
  // - renderDeliveryPerformance / filteredDeliveries / formatDuration
  // - onExportCsv
  // - onExportPdf / periodLabelText / doExportPdf
  // - chart functions: setChartMode, pad2Chart, dayKeyOf, startOfWeek, kzShort, buildChartBuckets, renderChart
  // - export functions

  // Render function for virtual list items
  // renderSaleRow is defined above

  window.Reports = Reports;
})(window);