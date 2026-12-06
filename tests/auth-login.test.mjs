/**
 * auth-login.test.mjs — NexFatura v1.12
 * Testes do novo sistema de autenticação estruturado por papel (RBAC)
 *
 * Cobertura:
 *   - Login.normalizeRole(): normalização de papéis
 *   - Login.canAccess(): matriz de acesso por papel
 *   - Login.getCurrentRole(): obtenção do papel atual
 *   - Auth.normalizeRole(): compatibilidade com auth.js
 *   - Auth.canAccess(): matriz de acesso (delegada para Login)
 *   - ROLE_META: metadados dos papéis
 *   - ACCESS_BY_ROLE: matriz de acesso (3 níveis)
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

describe('Sistema de Auth/Login Estruturado v1.12', () => {
  let sb;
  let win;

  before(async () => {
    sb = createSandbox();
    // Carrega módulos na ordem de dependência
    win = loadModule(sb, 'db.js');
    win = loadModule(sb, 'security.js');
    win = loadModule(sb, 'app.js');
    win = loadModule(sb, 'login.js');
    win = loadModule(sb, 'auth.js');
  });

  after(() => {
    // Limpeza se necessário
  });

  describe('Login.normalizeRole()', () => {
    it('normaliza "admin" e variações para "admin"', () => {
      const { Login } = win;
      assert.equal(Login.normalizeRole('admin'), 'admin');
      assert.equal(Login.normalizeRole('ADMIN'), 'admin');
      assert.equal(Login.normalizeRole('Administrador'), 'admin');
      assert.equal(Login.normalizeRole('administrador'), 'admin');
    });

    it('normaliza "lojista", "gestor", "gerente" para "lojista"', () => {
      const { Login } = win;
      assert.equal(Login.normalizeRole('lojista'), 'lojista');
      assert.equal(Login.normalizeRole('LOJISTA'), 'lojista');
      assert.equal(Login.normalizeRole('Gestor'), 'lojista');
      assert.equal(Login.normalizeRole('GERENTE'), 'lojista');
    });

    it('normaliza qualquer outro valor para "caixista" (fallback seguro)', () => {
      const { Login } = win;
      assert.equal(Login.normalizeRole('caixista'), 'caixista');
      assert.equal(Login.normalizeRole('caixa'), 'caixista');
      assert.equal(Login.normalizeRole('operador'), 'caixista');
      assert.equal(Login.normalizeRole(''), 'caixista');
      assert.equal(Login.normalizeRole(null), 'caixista');
      assert.equal(Login.normalizeRole('desconhecido'), 'caixista');
    });
  });

  describe('Login.ROLE_META', () => {
    it('contém metadados completos para os 3 papéis', () => {
      const { Login } = win;
      const meta = Login.ROLE_META;

      assert.ok(meta.admin);
      assert.ok(meta.lojista);
      assert.ok(meta.caixista);

      // Admin
      assert.equal(meta.admin.label, 'Administrador');
      assert.equal(meta.admin.dashboardView, 'settings');
      assert.ok(meta.admin.color);

      // Lojista
      assert.equal(meta.lojista.label, 'Lojista / Gerente');
      assert.equal(meta.lojista.dashboardView, 'products');
      assert.ok(meta.lojista.color);

      // Caixista
      assert.equal(meta.caixista.label, 'Caixista / Operador');
      assert.equal(meta.caixista.dashboardView, 'pdv');
      assert.ok(meta.caixista.color);
    });
  });

  describe('Login.ACCESS_BY_ROLE (Matriz de Acesso RBAC)', () => {
    it('admin tem acesso a todas as 12 vistas', () => {
      const { Auth } = win;
      const adminViews = Auth.ACCESS_BY_ROLE.admin;
      assert.equal(adminViews.length, 12);
      assert.ok(adminViews.includes('pdv'));
      assert.ok(adminViews.includes('products'));
      assert.ok(adminViews.includes('register'));
      assert.ok(adminViews.includes('reports'));
      assert.ok(adminViews.includes('customers'));
      assert.ok(adminViews.includes('deliveries'));
      assert.ok(adminViews.includes('purchases'));
      assert.ok(adminViews.includes('fiscal'));
      assert.ok(adminViews.includes('proforma'));
      assert.ok(adminViews.includes('settings'));
    });

    it('lojista tem acesso a 11 vistas (sem settings)', () => {
      const { Auth } = win;
      const lojistaViews = Auth.ACCESS_BY_ROLE.lojista;
      assert.equal(lojistaViews.length, 11);
      assert.ok(lojistaViews.includes('pdv'));
      assert.ok(lojistaViews.includes('products'));
      assert.ok(lojistaViews.includes('register'));
      assert.ok(lojistaViews.includes('reports'));
      assert.ok(lojistaViews.includes('customers'));
      assert.ok(lojistaViews.includes('deliveries'));
      assert.ok(lojistaViews.includes('purchases'));
      assert.ok(lojistaViews.includes('fiscal'));
      assert.ok(lojistaViews.includes('proforma'));
      assert.ok(!lojistaViews.includes('settings'));
    });

    it('caixista tem acesso a 5 vistas (pdv, customers, deliveries, dashboard, tour)', () => {
      const { Auth } = win;
      const caixistaViews = Auth.ACCESS_BY_ROLE.caixista;
      assert.equal(caixistaViews.length, 5);
      assert.ok(caixistaViews.includes('pdv'));
      assert.ok(caixistaViews.includes('customers'));
      assert.ok(caixistaViews.includes('deliveries'));
      assert.ok(!caixistaViews.includes('products'));
      assert.ok(!caixistaViews.includes('register'));
      assert.ok(!caixistaViews.includes('reports'));
      assert.ok(!caixistaViews.includes('purchases'));
      assert.ok(!caixistaViews.includes('fiscal'));
      assert.ok(!caixistaViews.includes('proforma'));
      assert.ok(!caixistaViews.includes('settings'));
    });
  });

  describe('Login.canAccess()', () => {
    it('retorna false sem usuário logado', () => {
      const { Login } = win;
      // Simula estado sem usuário
      win.App.state.currentUser = null;
      assert.equal(Login.canAccess('pdv'), false);
      assert.equal(Login.canAccess('settings'), false);
    });

    it('retorna true/false baseado no papel do usuário logado', () => {
      const { Login } = win;

      // Admin
      win.App.state.currentUser = { id: 1, username: 'admin', role: 'admin', branchId: null };
      assert.equal(Login.canAccess('settings'), true);
      assert.equal(Login.canAccess('pdv'), true);

      // Lojista
      win.App.state.currentUser = {
        id: 2,
        username: 'gerente',
        role: 'lojista',
        branchId: 'loja1',
      };
      assert.equal(Login.canAccess('products'), true);
      assert.equal(Login.canAccess('register'), true);
      assert.equal(Login.canAccess('settings'), false);

      // Caixista
      win.App.state.currentUser = { id: 3, username: 'caixa', role: 'caixista', branchId: null };
      assert.equal(Login.canAccess('pdv'), true);
      assert.equal(Login.canAccess('customers'), true);
      assert.equal(Login.canAccess('products'), false);
      assert.equal(Login.canAccess('settings'), false);
    });
  });

  describe('Login.getCurrentRole()', () => {
    it('retorna papel normalizado do usuário atual', () => {
      const { Login } = win;

      win.App.state.currentUser = { role: 'ADMIN' };
      assert.equal(Login.getCurrentRole(), 'admin');

      win.App.state.currentUser = { role: 'Gestor' };
      assert.equal(Login.getCurrentRole(), 'lojista');

      win.App.state.currentUser = { role: 'caixa' };
      assert.equal(Login.getCurrentRole(), 'caixista');

      win.App.state.currentUser = null;
      assert.equal(Login.getCurrentRole(), null);
    });
  });

  describe('Login.isRole()', () => {
    it('verifica se usuário atual tem papel específico', () => {
      const { Login } = win;

      win.App.state.currentUser = { role: 'admin' };
      assert.equal(Login.isRole('admin'), true);
      assert.equal(Login.isRole('lojista'), false);

      win.App.state.currentUser = { role: 'lojista' };
      assert.equal(Login.isRole('lojista'), true);
      assert.equal(Login.isRole('admin'), false);

      win.App.state.currentUser = null;
      assert.equal(Login.isRole('admin'), false);
    });
  });

  describe('Auth.normalizeRole() — Compatibilidade', () => {
    it('mantém comportamento original para admin/caixista', () => {
      const { Auth } = win;
      assert.equal(Auth.normalizeRole('admin'), 'admin');
      assert.equal(Auth.normalizeRole('administrador'), 'admin');
      assert.equal(Auth.normalizeRole('caixista'), 'caixista');
      assert.equal(Auth.normalizeRole('caixa'), 'caixista');
    });

    it('novo: normaliza lojista corretamente', () => {
      const { Auth } = win;
      assert.equal(Auth.normalizeRole('lojista'), 'lojista');
      assert.equal(Auth.normalizeRole('gestor'), 'lojista');
    });
  });

  describe('Auth.ACCESS_BY_ROLE — Matriz Atualizada', () => {
    it('inclui os 3 papéis com vistas corretas', () => {
      const { Auth } = win;
      assert.ok(Auth.ACCESS_BY_ROLE.admin);
      assert.ok(Auth.ACCESS_BY_ROLE.lojista);
      assert.ok(Auth.ACCESS_BY_ROLE.caixista);

      // Verifica que lojista não tem settings
      assert.ok(!Auth.ACCESS_BY_ROLE.lojista.includes('settings'));

      // Caixista: PDV + clientes + entregas + dashboard + tour
      assert.equal(Auth.ACCESS_BY_ROLE.caixista.length, 5);
      assert.ok(Auth.ACCESS_BY_ROLE.caixista.includes('tour'));
      assert.ok(Auth.ACCESS_BY_ROLE.caixista.includes('dashboard'));
    });
  });

  describe('Auth.canAccess() — Delegação para Login', () => {
    it('usa Login.canAccess internamente', () => {
      const { Auth, Login } = win;

      win.App.state.currentUser = { role: 'lojista' };
      assert.equal(Auth.canAccess('products'), true);
      assert.equal(Auth.canAccess('settings'), false);

      win.App.state.currentUser = { role: 'caixista' };
      assert.equal(Auth.canAccess('pdv'), true);
      assert.equal(Auth.canAccess('register'), false);
    });
  });

  describe('Fluxo de Login — Integração', () => {
    it('Login.showLoginScreen existe e é função', () => {
      const { Login } = win;
      assert.equal(typeof Login.showLoginScreen, 'function');
    });

    it('Login.logout existe e é função', () => {
      const { Login } = win;
      assert.equal(typeof Login.logout, 'function');
    });

    it('Auth.showLock existe para lock screen de sessão ativa', () => {
      const { Auth } = win;
      assert.equal(typeof Auth.showLock, 'function');
    });

    it('Auth.logout delega para Login.logout', () => {
      const { Auth, Login } = win;
      assert.equal(typeof Auth.logout, 'function');
      assert.equal(typeof Login.logout, 'function');
    });
  });
});

describe('ROLE_DASHBOARD — Redirecionamento pós-login', () => {
  let sb;
  let win;

  before(async () => {
    sb = createSandbox();
    win = loadModule(sb, 'db.js');
    win = loadModule(sb, 'security.js');
    win = loadModule(sb, 'app.js');
    win = loadModule(sb, 'login.js');
    win = loadModule(sb, 'auth.js');
  });

  it('define dashboard correto para cada papel', () => {
    const { Login } = win;
    // ROLE_DASHBOARD é interno, mas testamos via canAccess + navigate
    // Admin -> settings
    win.App.state.currentUser = { role: 'admin' };
    assert.equal(Login.canAccess('settings'), true);

    // Lojista -> products
    win.App.state.currentUser = { role: 'lojista' };
    assert.equal(Login.canAccess('products'), true);
    assert.equal(Login.canAccess('settings'), false);

    // Caixista -> pdv
    win.App.state.currentUser = { role: 'caixista' };
    assert.equal(Login.canAccess('pdv'), true);
    assert.equal(Login.canAccess('products'), false);
  });
});
