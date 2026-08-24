/**
 * purchases.js — NexFatura v4
 * Compras a fornecedores (entrada de mercadoria) e gestão de fornecedores.
 * Uma compra confirma dentro de uma transação: registo da compra, aumento de
 * stock dos produtos, atualização opcional do preço de custo e, quando paga
 * em dinheiro com o caixa aberto, movimento de caixa tipo "compra" (saída).
 * Vista restrita ao perfil Administrador.
 */
(function (window) {
  'use strict';

  var Purchases = {};
  var els = {};
  var allPurchases = [];
  var allSuppliers = [];
  var allProductsCache = [];

  // Itens em construção no formulário de nova compra
  var draftItems = [];
  var editingSupplierId = null;
  // v1.8 (Sprint 4) — render por páginas (mesmo padrão de products/reports).
  var purchasesPager = (window.App && window.App.createListPager)
    ? window.App.createListPager({ pageSize: 50, onMore: function () { renderList(); } })
    : null;

  Purchases.init = function () {
    cacheEls();
    bindEvents();
    refresh();
  };

  Purchases.onShow = function () {
    refresh();
  };

  function cacheEls() {
    els.monthTotal = document.getElementById('purchases-month-total');
    els.monthCount = document.getElementById('purchases-month-count');
    els.searchInput = document.getElementById('purchases-search-input');
    els.list = document.getElementById('purchases-list');
    els.emptyState = document.getElementById('purchases-empty-state');
    els.addBtn = document.getElementById('purchases-add-btn');
    els.suppliersBtn = document.getElementById('purchases-suppliers-btn');
  }

  function bindEvents() {
    els.searchInput.addEventListener('input', renderList);
    els.addBtn.addEventListener('click', openPurchaseModal);
    els.suppliersBtn.addEventListener('click', openSuppliersModal);
  }

  function refresh() {
    return Promise.all([
      window.db.purchases.orderBy('createdAt').reverse().toArray(),
      window.db.suppliers.orderBy('name').toArray()
    ]).then(function (results) {
      allPurchases = results[0];
      allSuppliers = results[1];
      return window.db.products.orderBy('name').toArray();
    }).then(function (products) {
      allProductsCache = products;
      renderMetrics();
      renderList();
    });
  }

  var escapeHtml = window.App.escapeHtml; // centralizado em app.js

  function renderMetrics() {
    // Total de compras no mês corrente.
    var now = new Date();
    var monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    var monthPurchases = allPurchases.filter(function (p) {
      return new Date(p.createdAt) >= monthStart;
    });
    var total = monthPurchases.reduce(function (sum, p) { return sum + p.total; }, 0);
    if (els.monthTotal) els.monthTotal.textContent = App.formatKz(total);
    if (els.monthCount) els.monthCount.textContent = monthPurchases.length;
  }

  function renderList() {
    var query = els.searchInput.value.trim().toLowerCase();
    if (purchasesPager) purchasesPager.reset(); // v1.8 — filtro mudou, 1ª página
    var filtered = allPurchases.filter(function (p) {
      if (!query) return true;
      var haystack = (p.supplierName || 'sem fornecedor') + ' ' +
        (p.items || []).map(function (i) { return i.name; }).join(' ');
      return haystack.toLowerCase().indexOf(query) !== -1;
    });

    els.list.innerHTML = '';
    els.emptyState.classList.toggle('hidden', filtered.length !== 0);

    // v1.8 — render por páginas (botão «Mostrar mais» no fim da lista).
    var renderRows = function (slice) {
    slice.forEach(function (p) {
      var itemsCount = (p.items || []).reduce(function (s, i) { return s + i.qty; }, 0);
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'purchase-row';
      row.innerHTML =
        '<div class="product-row-main">' +
        '<div class="product-row-name">' + escapeHtml(p.supplierName || 'Sem fornecedor') +
        (p.paidCash ? '' : ' <span class="tag-low">A prazo</span>') + '</div>' +
        '<div class="product-row-meta">' + App.formatDateTime(p.createdAt) + ' · ' + (p.items || []).length + ' produto(s)</div>' +
        '<div class="product-row-meta">' + escapeHtml((p.items || []).map(function (i) { return i.name; }).join(', ').slice(0, 60)) + '</div>' +
        '</div>' +
        '<div class="sale-row-total">' + App.formatKz(p.total) +
        '<div class="product-row-meta">' + itemsCount + ' un.</div></div>';
      row.addEventListener('click', function () { openPurchaseDetailModal(p); });
      els.list.appendChild(row);
    });
    };
    if (purchasesPager) {
      purchasesPager.paginate(filtered, renderRows, els.list);
    } else {
      renderRows(filtered);
    }
  }

  // -----------------------------------------------------------------------
  // Detalhe de uma compra (modal dinâmico)
  // -----------------------------------------------------------------------
  function openPurchaseDetailModal(purchase) {
    var itemsHtml = (purchase.items || []).map(function (i) {
      return '<div class="sale-detail-item"><span>' + escapeHtml(i.name) + ' x' + i.qty +
        ' @ ' + App.formatKz(i.costPrice) + '</span><span>' + App.formatKz(i.costPrice * i.qty) + '</span></div>';
    }).join('');

    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box">' +
      '<div class="modal-box-header"><h2>Detalhe da Compra</h2></div>' +
      '<p class="card-subtitle">' + escapeHtml(purchase.supplierName || 'Sem fornecedor') + ' · ' +
      App.formatDateTime(purchase.createdAt) + '</p>' +
      '<div class="sale-detail-items">' + itemsHtml + '</div>' +
      '<div class="sale-detail-totals">' +
      '<div class="sale-detail-item sale-detail-grand"><span>Total</span><span>' + App.formatKz(purchase.total) + '</span></div>' +
      '<div class="sale-detail-item"><span>Pagamento</span><span>' + (purchase.paidCash ? 'Dinheiro' : 'A prazo') + '</span></div>' +
      (purchase.userName ? '<div class="sale-detail-item"><span>Registada por</span><span>' + escapeHtml(purchase.userName) + '</span></div>' : '') +
      '</div>' +
      '<button type="button" class="btn btn-primary btn-block" data-action="close">Fechar</button>' +
      '</div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

    function close() {
      overlay.classList.remove('modal-visible');
      setTimeout(function () { overlay.remove(); }, 200);
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('[data-action="close"]').addEventListener('click', close);
  }

  // -----------------------------------------------------------------------
  // Gestão de Fornecedores (CRUD)
  // -----------------------------------------------------------------------
  function openSuppliersModal() {
    var listHtml = allSuppliers.map(function (s) {
      return '<div class="supplier-row" data-id="' + s.id + '">' +
        '<div class="product-row-main" data-action="edit">' +
        '<div class="product-row-name">' + escapeHtml(s.name) + '</div>' +
        '<div class="product-row-meta">' + escapeHtml(s.phone || '—') +
        (s.notes ? ' · ' + escapeHtml(s.notes) : '') + '</div>' +
        '</div>' +
        '<button type="button" class="qty-remove" data-action="delete" aria-label="Eliminar">✕</button>' +
        '</div>';
    }).join('');

    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box suppliers-modal-box">' +
      '<div class="modal-box-header"><h2>Fornecedores</h2></div>' +
      '<div class="printers-list">' +
      (listHtml || '<p class="empty-hint">Nenhum fornecedor registado. Adicione o primeiro abaixo.</p>') +
      '</div>' +
      '<label class="field-label">Novo fornecedor</label>' +
      '<input id="supplier-field-name" type="text" class="input-field" placeholder="Nome do fornecedor">' +
      '<input id="supplier-field-phone" type="text" class="input-field" placeholder="Telefone (opcional)" style="margin-top:8px;">' +
      '<input id="supplier-field-notes" type="text" class="input-field" placeholder="Notas (opcional)" style="margin-top:8px;">' +
      '<button type="button" class="btn btn-primary btn-block" data-action="add">Adicionar Fornecedor</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-action="close">Fechar</button>' +
      '</div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

    function close() {
      overlay.classList.remove('modal-visible');
      setTimeout(function () { overlay.remove(); }, 200);
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('[data-action="close"]').addEventListener('click', close);

    overlay.querySelector('[data-action="add"]').addEventListener('click', function () {
      var nameInput = overlay.querySelector('#supplier-field-name');
      var phoneInput = overlay.querySelector('#supplier-field-phone');
      var notesInput = overlay.querySelector('#supplier-field-notes');
      var name = nameInput.value.trim();
      if (!name) {
        App.toast('Indique o nome do fornecedor.', 'error');
        return;
      }
      window.db.suppliers.add({
        name: name,
        phone: phoneInput.value.trim(),
        notes: notesInput.value.trim(),
        createdAt: new Date().toISOString()
      }).then(function () {
        App.toast('Fornecedor adicionado.', 'success');
        close();
        refresh().then(openSuppliersModal);
      }).catch(function (err) {
        console.error(err);
        App.toast('Erro ao adicionar fornecedor.', 'error');
      });
    });

    // Editar / eliminar fornecedores existentes
    overlay.querySelectorAll('.supplier-row').forEach(function (rowEl) {
      var id = Number(rowEl.getAttribute('data-id'));
      rowEl.querySelector('[data-action="edit"]').addEventListener('click', function () {
        var supplier = allSuppliers.find(function (s) { return s.id === id; });
        if (!supplier) return;
        close();
        openSupplierFormModal(supplier);
      });
      rowEl.querySelector('[data-action="delete"]').addEventListener('click', function (e) {
        e.stopPropagation();
        App.confirm('Eliminar este fornecedor?', { dangerous: true, confirmText: 'Eliminar' })
          .then(function (ok) {
            if (!ok) return Promise.resolve(null);
            return window.db.purchases.where('supplierId').equals(id).count().then(function (count) {
              if (count > 0) {
                App.toast('Não é possível eliminar: existem compras associadas.', 'error');
                return null;
              }
              return window.db.suppliers.delete(id).then(function () {
                App.toast('Fornecedor eliminado.', 'success');
                close();
                refresh();
              });
            });
          })
          .catch(function (err) {
            console.error(err);
            App.toast('Erro ao eliminar fornecedor.', 'error');
          });
      });
    });
  }

  function openSupplierFormModal(supplier) {
    editingSupplierId = supplier.id;
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box">' +
      '<div class="modal-box-header"><h2>Editar Fornecedor</h2></div>' +
      '<label class="field-label">Nome</label>' +
      '<input id="supplier-edit-name" type="text" class="input-field" value="' + escapeHtml(supplier.name) + '">' +
      '<label class="field-label" style="margin-top:8px;">Telefone</label>' +
      '<input id="supplier-edit-phone" type="text" class="input-field" value="' + escapeHtml(supplier.phone || '') + '">' +
      '<label class="field-label" style="margin-top:8px;">Notas</label>' +
      '<input id="supplier-edit-notes" type="text" class="input-field" value="' + escapeHtml(supplier.notes || '') + '">' +
      '<button type="button" class="btn btn-primary btn-block" data-action="save">Guardar</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-action="cancel">Cancelar</button>' +
      '</div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

    function close() {
      overlay.classList.remove('modal-visible');
      setTimeout(function () { overlay.remove(); }, 200);
      editingSupplierId = null;
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('[data-action="cancel"]').addEventListener('click', close);
    overlay.querySelector('[data-action="save"]').addEventListener('click', function () {
      var name = overlay.querySelector('#supplier-edit-name').value.trim();
      if (!name) {
        App.toast('Indique o nome do fornecedor.', 'error');
        return;
      }
      window.db.suppliers.update(supplier.id, {
        name: name,
        phone: overlay.querySelector('#supplier-edit-phone').value.trim(),
        notes: overlay.querySelector('#supplier-edit-notes').value.trim()
      }).then(function () {
        App.toast('Fornecedor atualizado.', 'success');
        close();
        refresh().then(openSuppliersModal);
      }).catch(function (err) {
        console.error(err);
        App.toast('Erro ao guardar fornecedor.', 'error');
      });
    });
  }

  // -----------------------------------------------------------------------
  // Nova compra (entrada de mercadoria)
  // -----------------------------------------------------------------------
  function openPurchaseModal() {
    draftItems = [];

    var supplierOptions = '<option value="">— Sem fornecedor —</option>' +
      allSuppliers.map(function (s) {
        return '<option value="' + s.id + '">' + escapeHtml(s.name) + '</option>';
      }).join('');
    var productOptions = allProductsCache.map(function (p) {
      return '<option value="' + p.id + '">' + escapeHtml(p.name) + ' (' + p.stockQuantity + ' un.)</option>';
    }).join('');

    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box purchase-modal-box">' +
      '<div class="modal-box-header"><h2>Nova Compra</h2></div>' +

      '<label class="field-label">Fornecedor</label>' +
      '<select id="purchase-supplier-select" class="select-field">' + supplierOptions + '</select>' +

      '<label class="field-label" style="margin-top:10px;">Produto</label>' +
      '<select id="purchase-product-select" class="select-field">' + productOptions + '</select>' +
      '<div class="input-with-button" style="margin-top:8px;">' +
      '<input id="purchase-qty-input" type="number" min="1" value="1" class="input-field" placeholder="Qtd">' +
      '<input id="purchase-cost-input" type="text" inputmode="decimal" class="input-field" placeholder="Custo unit. Kz">' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="add-item">Adicionar</button>' +
      '</div>' +

      '<div id="purchase-draft-items" class="return-items-list"></div>' +

      '<label class="update-auto-row" style="margin-top:10px;"><span>Atualizar custo do produto</span>' +
      '<input id="purchase-update-cost" type="checkbox" checked></label>' +
      '<label class="update-auto-row"><span>Pago em dinheiro agora</span>' +
      '<input id="purchase-paid-cash" type="checkbox" checked></label>' +

      '<p class="card-subtitle" id="purchase-total-display">Total: ' + App.formatKz(0) + '</p>' +
      '<button type="button" class="btn btn-primary btn-block btn-lg" data-action="confirm">Confirmar Compra</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-action="cancel">Cancelar</button>' +
      '</div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

    function close() {
      overlay.classList.remove('modal-visible');
      setTimeout(function () { overlay.remove(); }, 200);
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('[data-action="cancel"]').addEventListener('click', close);

    function renderDraft() {
      var container = overlay.querySelector('#purchase-draft-items');
      var total = draftItems.reduce(function (sum, i) { return sum + i.costPrice * i.qty; }, 0);
      container.innerHTML = draftItems.map(function (i, idx) {
        return '<div class="cart-item-row"><div class="cart-item-info">' +
          '<div class="cart-item-name">' + escapeHtml(i.name) + '</div>' +
          '<div class="cart-item-price">' + i.qty + ' × ' + App.formatKz(i.costPrice) + '</div>' +
          '</div><div class="cart-item-controls">' +
          '<button type="button" class="qty-remove" data-remove="' + idx + '" aria-label="Remover">✕</button>' +
          '</div></div>';
      }).join('');
      container.querySelectorAll('[data-remove]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          draftItems.splice(Number(btn.getAttribute('data-remove')), 1);
          renderDraft();
        });
      });
      overlay.querySelector('#purchase-total-display').textContent = 'Total: ' + App.formatKz(total);
    }

    overlay.querySelector('[data-action="add-item"]').addEventListener('click', function () {
      var productId = Number(overlay.querySelector('#purchase-product-select').value);
      var qty = parseInt(overlay.querySelector('#purchase-qty-input').value, 10);
      var cost = App.parseCurrencyInput(overlay.querySelector('#purchase-cost-input').value);
      var product = allProductsCache.find(function (p) { return p.id === productId; });
      if (!product) {
        App.toast('Selecione um produto.', 'error');
        return;
      }
      if (isNaN(qty) || qty < 1) {
        App.toast('Quantidade inválida.', 'error');
        return;
      }
      if (cost <= 0) {
        App.toast('Indique o custo unitário do produto.', 'error');
        return;
      }
      var existing = draftItems.find(function (i) { return i.productId === productId; });
      if (existing) {
        existing.qty += qty;
        existing.costPrice = cost; // último custo indicado prevalece
      } else {
        draftItems.push({ productId: productId, name: product.name, qty: qty, costPrice: cost });
      }
      overlay.querySelector('#purchase-qty-input').value = '1';
      overlay.querySelector('#purchase-cost-input').value = '';
      renderDraft();
    });

    overlay.querySelector('[data-action="confirm"]').addEventListener('click', function () {
      if (draftItems.length === 0) {
        App.toast('Adicione pelo menos um produto à compra.', 'error');
        return;
      }
      var total = draftItems.reduce(function (sum, i) { return sum + i.costPrice * i.qty; }, 0);
      var supplierId = Number(overlay.querySelector('#purchase-supplier-select').value) || null;
      var supplier = allSuppliers.find(function (s) { return s.id === supplierId; });
      var paidCash = overlay.querySelector('#purchase-paid-cash').checked;
      var updateCost = overlay.querySelector('#purchase-update-cost').checked;

      function process() {
        var nowIso = new Date().toISOString();
        var userName = (window.App && window.App.state.currentUser)
          ? window.App.state.currentUser.username : null;

        window.db.transaction('rw',
          window.db.purchases, window.db.products, window.db.registerMovements,
          function () {
            return window.db.purchases.add({
              supplierId: supplierId,
              supplierName: supplier ? supplier.name : null,
              items: draftItems.map(function (i) { return { productId: i.productId, name: i.name, qty: i.qty, costPrice: i.costPrice }; }),
              total: total,
              paidCash: paidCash,
              userName: userName,
              createdAt: nowIso
            }).then(function () {
              var stockUps = draftItems.map(function (i) {
                return window.db.products.get(i.productId).then(function (product) {
                  if (!product) return;
                  var patch = {
                    stockQuantity: product.stockQuantity + i.qty,
                    updatedAt: nowIso
                  };
                  // v4 — atualiza também o preço de custo do produto, se pedido.
                  if (updateCost) patch.costPrice = i.costPrice;
                  return window.db.products.update(i.productId, patch);
                });
              });
              var movement = (paidCash && App.state.activeRegisterSession)
                ? window.db.registerMovements.add({
                    sessionId: App.state.activeRegisterSession.id,
                    type: 'compra',
                    amount: total,
                    reason: 'Compra' + (supplier ? ' — ' + supplier.name : '') +
                      ' (' + draftItems.reduce(function (s, i) { return s + i.qty; }, 0) + ' un.)',
                    userName: userName,
                    createdAt: nowIso
                  })
                : Promise.resolve(null);
              return Promise.all(stockUps).then(function () { return movement; });
            });
          })
          .then(function () {
            App.toast('Compra registada. Stock atualizado.', 'success');
            if (App.refreshRegisterBadge) App.refreshRegisterBadge();
            close();
            refresh();
          })
          .catch(function (err) {
            console.error(err);
            App.toast('Erro ao registar a compra.', 'error');
          });
      }

      if (paidCash && !App.state.activeRegisterSession) {
        App.confirm('O caixa físico está fechado. A saída de dinheiro não será registada no caixa. Continuar?', { dangerous: true, confirmText: 'Continuar' })
          .then(function (ok) { if (ok) process(); });
        return;
      }
      process();
    });

    renderDraft();
  }

  window.Purchases = Purchases;
})(window);
