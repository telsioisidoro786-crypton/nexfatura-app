/**
 * auth.js — NexFatura (Mini-PDV Offline)
 * Controlo de acesso por PIN com perfis Administrador / Caixista.
 * Ecrã de bloqueio no arranque, botão de bloqueio no cabeçalho, restrição
 * de vistas por perfil e gestão de utilizadores em Definições (só admin).
 * Todas as ações sensíveis (sangrias, cancelamentos, movimentos) ficam
 * auditadas com o nome do operador nas respetivas tabelas.
 */
(function (window) {
  'use strict';

  var Auth = {};
  var els = {};

  // -----------------------------------------------------------------------
  // Estado
  // -----------------------------------------------------------------------
  function getUser() { return window.App ? window.App.state.currentUser : null; }
  function isLogged() { return !!getUser(); }
  /** v6 — Normaliza o papel para comparações seguras. Falha fechada:
   *  só 'admin'/'administrador' (qualquer capitalização) é administrador;
   *  valores legados/desconhecidos ('caixa', 'caixista', null…) ficam
   *  sempre com permissões de caixista. */
  function normalizeRole(role) {
    var r = String(role || '').toLowerCase().trim();
    return (r === 'admin' || r === 'administrador') ? 'admin' : 'cashier';
  }
  function isAdmin() { return isLogged() && normalizeRole(getUser().role) === 'admin'; }

  /** Vistas permitidas por perfil. Caixista opera a frente de caixa, clientes
   *  e entregas (v5). 'purchases' (Compras) e Definições ficam só no admin. */
  var ACCESS_BY_ROLE = {
    admin: ['pdv', 'products', 'register', 'reports', 'customers', 'deliveries', 'purchases', 'settings'],
    cashier: ['pdv', 'customers', 'deliveries']
  };

  Auth.canAccess = function (viewName) {
    var user = getUser();
    if (!user) return false;
    var allowed = ACCESS_BY_ROLE[normalizeRole(user.role)] || ACCESS_BY_ROLE.cashier;
    return allowed.indexOf(viewName) !== -1;
  };

  // -----------------------------------------------------------------------
  // Init (chamado pelo app.js após dbReady)
  // -----------------------------------------------------------------------
  Auth.init = function () {
    cacheEls();
    bindEvents();
    window.App.state.currentUser = null;
    // v6 — baseline fechada: nada visível atrás do ecrã de bloqueio até haver login.
    applyRoleUI();
    showLock();
  };

  function cacheEls() {
    els.overlay = document.getElementById('auth-lock');
    els.userSelect = document.getElementById('lock-user-select');
    els.pinInput = document.getElementById('lock-pin-input');
    els.loginBtn = document.getElementById('lock-login-btn');
    els.error = document.getElementById('lock-error');
    els.hint = document.getElementById('lock-hint');
    els.chip = document.getElementById('header-user-chip');
    els.lockBtn = document.getElementById('btn-lock');
    els.usersCard = document.getElementById('settings-users-card');
    els.usersList = document.getElementById('settings-users-list');
    els.addUserBtn = document.getElementById('settings-add-user-btn');
  }

  function bindEvents() {
    els.loginBtn.addEventListener('click', tryLogin);
    els.pinInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); tryLogin(); }
    });
    els.userSelect.addEventListener('change', function () {
      els.pinInput.value = '';
      hideError();
      updateHint();
    });
    els.lockBtn.addEventListener('click', logout);
    if (els.addUserBtn) {
      els.addUserBtn.addEventListener('click', function () { openUserForm(null); });
    }
  }

  // -----------------------------------------------------------------------
  // Ecrã de bloqueio
  // -----------------------------------------------------------------------
  function loadActiveUsers() {
    return window.db.users.where('active').equals(1).toArray()
      .then(function (users) {
        users.sort(function (a, b) { return (a.username || '').localeCompare(b.username || ''); });
        return users;
      });
  }

  function showLock() {
    hideError();
    els.pinInput.value = '';
    loadActiveUsers().then(function (users) {
      els.userSelect.innerHTML = '';
      if (users.length === 0) {
        // Salvaguarda extrema: sem utilizadores ativos, permite criar admin de emergência.
        var opt = document.createElement('option');
        opt.value = '__recover__';
        opt.textContent = 'Recuperação de acesso';
        els.userSelect.appendChild(opt);
        els.hint.textContent = 'Sem utilizadores ativos. Ao entrar será criado o administrador.';
        els.hint.classList.remove('hidden');
      } else {
        var lastId = Number(localStorage.getItem('nexfatura_last_user') || 0);
        users.forEach(function (u) {
          var opt = document.createElement('option');
          opt.value = String(u.id);
          opt.textContent = u.username + (normalizeRole(u.role) === 'admin' ? ' · Administrador' : '');
          if (u.id === lastId) opt.selected = true;
          els.userSelect.appendChild(opt);
        });
        updateHint();
      }
      els.overlay.classList.remove('hidden');
      requestAnimationFrame(function () { els.overlay.classList.add('modal-visible'); });
      setTimeout(function () { els.pinInput.focus(); }, 250);
    });
  }

  function hideLock() {
    els.overlay.classList.remove('modal-visible');
    setTimeout(function () { els.overlay.classList.add('hidden'); }, 200);
  }

  function showError(msg) {
    els.error.textContent = msg;
    els.error.classList.remove('hidden');
  }
  function hideError() { els.error.classList.add('hidden'); }

  function updateHint() {
    var id = Number(els.userSelect.value);
    if (!id || isNaN(id)) { els.hint.classList.add('hidden'); return; }
    window.db.users.get(id).then(function (u) {
      if (!u) { els.hint.classList.add('hidden'); return; }
      // v1.5 — deteção do PIN inicial suporta formato legado e pbkdf2 (Security)
      var p = window.Security.isDefaultPinHash(u.pinHash);
      return Promise.resolve(p).then(function (isDefault) {
        if (normalizeRole(u.role) === 'admin' && isDefault) {
          els.hint.textContent = 'PIN inicial do administrador: ' + window.DEFAULT_ADMIN_PIN + ' — será pedido um novo PIN após entrar.';
          els.hint.classList.remove('hidden');
        } else {
          els.hint.classList.add('hidden');
        }
      });
    });
  }

  function tryLogin() {
    var pin = els.pinInput.value.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      showError('O PIN deve ter entre 4 e 6 dígitos.');
      els.pinInput.value = '';
      return;
    }

    var finishLogin = function (user) {
      // v6 — papel normalizado no estado da sessão (fonte única de verdade).
      window.App.state.currentUser = { id: user.id, username: user.username, role: normalizeRole(user.role) };
      localStorage.setItem('nexfatura_last_user', String(user.id));
      hideError();
      els.pinInput.value = '';
      hideLock();
      applyRoleUI();
      renderHeaderChip();
      renderUsersCard();
      App.toast('Bem-vindo, ' + user.username + '.', 'success');
      // v1.9 (F3) — o gerente abre o app e JÁ sabe se há stock no mínimo.
      if (window.App.refreshStockAlert) App.refreshStockAlert(true);
    };

    if (els.userSelect.value === '__recover__') {
      // Cria um novo administrador com PIN indicado (caso extremo: ninguém ativo).
      // v1.5 — PIN já gravado em PBKDF2 (Security).
      window.Security.hashPin(pin).then(function (hash) {
        return window.db.transaction('rw', window.db.users, function () {
          return window.db.users.add({
            username: 'Administrador',
            pinHash: hash,
            role: 'admin',
            active: 1,
            createdAt: new Date().toISOString()
          });
        });
      }).then(function (id) {
        finishLogin({ id: id, username: 'Administrador', role: 'admin' });
      }).catch(function (err) {
        console.error(err);
        showError('Não foi possível recuperar o acesso.');
      });
      return;
    }

    var userId = Number(els.userSelect.value);
    window.db.users.get(userId).then(function (user) {
      if (!user || !user.active) {
        showError('Utilizador indisponível.');
        return;
      }
      // v1.5 — bloqueio por tentativas falhadas (por nome de utilizador).
      var lock = window.Security.checkLockout(user.username);
      if (lock.locked) {
        showError('Bloqueado por tentativas excessivas. Tente dentro de ' + lock.remainingMin + ' min.');
        els.pinInput.value = '';
        return;
      }
      // v1.5 — verificação unificada (pbkdf2 ou legado) + migração transparente.
      return window.Security.verifyPin(pin, user.pinHash).then(function (result) {
        if (!result.ok) {
          var after = window.Security.recordFailure(user.username);
          showError(after.locked
            ? 'PIN incorreto. Utilizador bloqueado por ' + after.remainingMin + ' min.'
            : 'PIN incorreto. Restam ' + after.attemptsLeft + ' tentativas.');
          els.pinInput.value = '';
          return;
        }
        window.Security.clearFailures(user.username);
        var proceed = function () { finishLogin(user); };
        if (result.needsUpgrade) {
          // Migração silenciosa legado → pbkdf2 no primeiro login bem-sucedido.
          window.Security.hashPin(pin).then(function (hash) {
            return window.db.users.update(user.id, { pinHash: hash });
          }).then(proceed);
          return;
        }
        // v1.5 — PIN inicial «1234» (qualquer formato): troca obrigatória antes de entrar.
        window.Security.isDefaultPinHash(user.pinHash).then(function (isDefault) {
          if (isDefault) {
            openUserForm(user, 'pin', { forced: true, onSuccess: proceed });
          } else {
            proceed();
          }
        });
      });
    }).catch(function (err) {
      console.error(err);
      showError('Erro ao verificar credenciais.');
    });
  }

  function logout() {
    window.App.state.currentUser = null;
    renderHeaderChip();
    // v6 — repõe a UI na baseline fechada enquanto bloqueado.
    applyRoleUI();
    showLock();
  }

  // -----------------------------------------------------------------------
  // Aplicação de permissões à interface
  // -----------------------------------------------------------------------
  Auth.applyRoleUI = applyRoleUI;

  function applyRoleUI() {
    var user = getUser();

    // Tabs não autorizadas ficam escondidas para caixistas.
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      var view = btn.getAttribute('data-view');
      // O botão «Mais» não representa uma vista — nunca é escondido por perfil.
      if (!view) return;
      btn.classList.toggle('hidden', !Auth.canAccess(view));
    });

    // v6 — se nenhum item do submenu for acessível, o próprio botão «Mais»
    // desaparece (evita abrir um popover vazio para o caixista).
    var moreWrap = document.querySelector('.tab-more-wrap');
    if (moreWrap) {
      var anySubVisible = Array.prototype.some.call(
        document.querySelectorAll('.submenu-item'),
        function (item) { return !item.classList.contains('hidden'); }
      );
      moreWrap.classList.toggle('hidden', !anySubVisible);
    }

    // Se a vista atual deixou de ser acessível, volta ao PDV.
    if (user && !Auth.canAccess(window.App.state.currentView)) {
      window.App.navigate('pdv');
    }

    // Movimentos de caixa (sangria/suprimento/fecho) são reservados ao admin.
    var adminOnlyIds = ['register-sangria-btn', 'register-suprimento-btn', 'register-close-btn'];
    adminOnlyIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !isAdmin());
    });

    // Gestão de utilizadores só visível ao administrador.
    if (els.usersCard) els.usersCard.classList.toggle('hidden', !isAdmin());
  }

  function renderHeaderChip() {
    var user = getUser();
    if (!els.chip) return;
    if (user) {
      els.chip.textContent = user.username + (normalizeRole(user.role) === 'admin' ? ' · Admin' : ' · Caixista');
      els.chip.className = 'badge badge-open';
      els.chip.classList.add('user-chip');
    } else {
      els.chip.textContent = '';
      els.chip.className = 'badge badge-closed hidden';
    }
  }

  // -----------------------------------------------------------------------
  // Gestão de utilizadores (Definições — apenas administrador)
  // -----------------------------------------------------------------------
  Auth.renderUsersCard = renderUsersCard;

  function renderUsersCard() {
    if (!els.usersList || !isAdmin()) return;
    window.db.users.toArray().then(function (users) {
      users.sort(function (a, b) { return (a.username || '').localeCompare(b.username || ''); });
      els.usersList.innerHTML = '';
      users.forEach(function (u) {
        var row = document.createElement('div');
        row.className = 'printer-row';
        var self = getUser() && u.id === getUser().id;
        row.innerHTML =
          '<div class="printer-row-main">' +
          '<div class="printer-row-name">' + escapeHtml(u.username) +
          (normalizeRole(u.role) === 'admin' ? ' <span class="tag-default">Admin</span>' : '') +
          (!u.active ? ' <span class="tag-cancelled">Inativo</span>' : '') +
          (self ? ' <span class="tag-default">(você)</span>' : '') + '</div>' +
          '<div class="printer-row-meta">PIN ••••</div>' +
          '</div>' +
          '<div class="printer-row-actions">' +
          '<button type="button" class="btn btn-outline btn-sm" data-action="pin">Alterar PIN</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle">' + (u.active ? 'Desativar' : 'Ativar') + '</button>' +
          '</div>';

        row.querySelector('[data-action="pin"]').addEventListener('click', function () { openPinForm(u); });
        row.querySelector('[data-action="toggle"]').addEventListener('click', function () { toggleActive(u); });
        els.usersList.appendChild(row);
      });

      var empty = document.getElementById('settings-users-empty');
      if (empty) empty.classList.toggle('hidden', users.length !== 0);
    });
  }

  function countActiveAdmins(exceptId) {
    return window.db.users.filter(function (u) {
      return u.active && normalizeRole(u.role) === 'admin' && u.id !== exceptId;
    }).count();
  }

  function toggleActive(user) {
    if (getUser() && user.id === getUser().id) {
      App.toast('Não pode desativar o seu próprio utilizador.', 'error');
      return;
    }
    var next = user.active ? 0 : 1;
    var proceed = function () {
      window.db.users.update(user.id, { active: next })
        .then(function () {
          App.toast(next ? 'Utilizador ativado.' : 'Utilizador desativado.', 'success');
          renderUsersCard();
          if (!next) {
            // Recarrega a lista do ecrã de bloqueio caso esteja visível.
            if (!els.overlay.classList.contains('hidden')) showLock();
          }
        })
        .catch(function (err) { console.error(err); App.toast('Erro ao atualizar utilizador.', 'error'); });
    };
    if (!next) {
      countActiveAdmins(user.id).then(function (n) {
        if (normalizeRole(user.role) === 'admin' && n === 0) {
          App.toast('Tem de existir pelo menos um administrador ativo.', 'error');
          return;
        }
        proceed();
      });
    } else {
      proceed();
    }
  }

  /**
   * Formulário dinâmico (padrão App.confirm) para criar utilizador ou alterar PIN.
   * mode: 'new' | 'pin'
   * v1.5 — opts.forced: modal não fechável (troca obrigatória do PIN inicial);
   *        após gravar chama opts.onSuccess (continua o login pendente).
   */
  function openUserForm(user, modeOverride, opts) {
    var options = opts || {};
    var mode = modeOverride || (user ? 'pin' : 'new');
    var forced = !!options.forced;
    var title = mode === 'new' ? 'Novo Utilizador' : (forced ? 'Defina um novo PIN' : 'Alterar PIN');
    var subtitle = mode === 'new' ? '' :
      '<p class="card-subtitle">' +
      (forced
        ? 'Por segurança, <strong>' + escapeHtml(user.username) + '</strong> tem de substituir o PIN inicial antes de continuar.'
        : 'A alterar o PIN de <strong>' + escapeHtml(user.username) + '</strong>.') +
      '</p>';
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box">' +
      '<div class="modal-box-header"><h2>' + title + '</h2>' +
      (forced ? '' : '<button type="button" class="icon-btn" data-action="close" aria-label="Fechar">✕</button>') +
      '</div>' +
      '<form class="modal-form">' +
      (mode === 'new'
        ? '<label class="field-label" for="user-form-name">Nome do utilizador</label>' +
          '<input id="user-form-name" type="text" class="input-field" maxlength="24" required>'
        : subtitle) +
      '<label class="field-label" for="user-form-pin">PIN (4 a 6 dígitos)</label>' +
      '<input id="user-form-pin" type="password" inputmode="numeric" autocomplete="off" class="input-field" maxlength="6" required>' +
      (mode === 'new'
        ? '<label class="field-label" for="user-form-role">Perfil</label>' +
          '<select id="user-form-role" class="input-field select-field">' +
          '<option value="cashier">Caixista</option><option value="admin">Administrador</option></select>'
        : '') +
      '<button type="submit" class="btn btn-primary btn-block btn-lg">' + (forced ? 'Continuar' : 'Guardar') + '</button>' +
      '</form></div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function () { overlay.classList.add('modal-visible'); });

    function close() {
      if (forced) return; // troca obrigatória não pode ser dispensada
      overlay.classList.remove('modal-visible');
      setTimeout(function () { overlay.remove(); }, 200);
    }
    var closeBtn = overlay.querySelector('[data-action="close"]');
    if (closeBtn) closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

    overlay.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var pin = overlay.querySelector('#user-form-pin').value.trim();
      if (!/^\d{4,6}$/.test(pin)) {
        App.toast('O PIN deve ter entre 4 e 6 dígitos.', 'error');
        return;
      }
      // v1.5 — bloqueia reutilizar «1234» quando a troca é obrigatória.
      if (forced && pin === window.DEFAULT_ADMIN_PIN) {
        App.toast('Escolha um PIN diferente do inicial.', 'error');
        return;
      }
      // v1.5 — hash PBKDF2 (assíncrono).
      window.Security.hashPin(pin).then(function (hash) {
        var payload = { pinHash: hash };
        var chain;
        if (mode === 'new') {
          var name = overlay.querySelector('#user-form-name').value.trim();
          var role = overlay.querySelector('#user-form-role').value;
          if (!name) {
            App.toast('Indique o nome do utilizador.', 'error');
            return;
          }
          payload.username = name;
          payload.role = role;
          payload.active = 1; // IndexedDB não indexa booleans
          payload.createdAt = new Date().toISOString();
          chain = window.db.users.add(payload);
        } else {
          chain = window.db.users.update(user.id, payload);
        }
        return chain.then(function () {
          App.toast(mode === 'new' ? 'Utilizador criado.' : 'PIN atualizado.', 'success');
          close();
          renderUsersCard();
          if (!els.overlay.classList.contains('hidden')) showLock();
          if (options.onSuccess) options.onSuccess();
        });
      }).catch(function (err) {
        console.error(err);
        var msg = (err && err.message && err.message.indexOf('uniqueness') !== -1)
          ? 'Já existe um utilizador com esse nome.'
          : 'Erro ao guardar utilizador.';
        App.toast(msg, 'error');
      });
    });

    setTimeout(function () { overlay.querySelector('#user-form-pin').focus(); }, 250);
  }

  function openPinForm(user) { openUserForm(user, 'pin'); }

  var escapeHtml = window.App.escapeHtml; // centralizado em app.js

  window.Auth = Auth;
})(window);
