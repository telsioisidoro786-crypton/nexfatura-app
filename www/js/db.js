/**
 * db.js — Mini-PDV Offline
 * Dexie (IndexedDB) database definition, schema versioning and initial seed data.
 * Exposed globally as `window.db`.
 */
(function (window) {
  'use strict';

  if (typeof Dexie === 'undefined') {
    console.error('Dexie library not loaded. Check js/vendor/dexie.min.js');
    return;
  }

  var db = new Dexie('MiniPDVDB');

  // ---------------------------------------------------------------------
  // Schema
  // ---------------------------------------------------------------------
  db.version(1).stores({
    products: '++id, &barcode, name, category, stockQuantity',
    categories: '++id, &name',
    sales: '++id, &receiptNumber, registerSessionId, createdAt, status',
    registerSessions: '++id, status, openedAt',
    registerMovements: '++id, sessionId, type, createdAt'
  });

  // v2 — Definições: dados da empresa (nome/logótipo no recibo) e impressoras
  // emparelhadas (Bluetooth / USB). Ficheiros pré-existentes de v1 mantêm-se
  // intactos; apenas as duas novas tabelas são adicionadas.
  db.version(2).stores({
    settings: '++id',
    printers: '++id, type, isDefault'
  });

  // v3 — Utilizadores com PIN (perfis admin/caixista), Clientes e a respetiva
  // conta-corrente ("fiado"): creditTx guarda débitos (vendas fiado), pagamentos
  // e ajustes. Tabelas puramente aditivas; nada existente é alterado.
  db.version(3).stores({
    users: '++id, &username, role, active',
    customers: '++id, name, phone',
    creditTx: '++id, customerId, saleId, type, createdAt'
  });

  // v4 — Compras a fornecedores (entrada de mercadoria), Fornecedores e
  // Devoluções de vendas (totais ou parciais). Tabelas puramente aditivas;
  // nada existente é alterado.
  db.version(4).stores({
    suppliers: '++id, name, phone',
    purchases: '++id, supplierId, createdAt',
    returns: '++id, saleId, createdAt'
  });

  // v5 — Entregas (domicílio): encomendas registadas manualmente ou ligadas a
  // uma venda, com ciclo de estados pendente → em rota → entregue/falhada.
  // Campos lat/lng ficam reservados para a etapa de GPS. Tabela puramente
  // aditiva; nada existente é alterado.
  db.version(5).stores({
    deliveries: '++id, customerId, saleId, status, createdAt'
  });

  // v1.9 (Sprint 6/F1) — contas a pagar: a dívida «a prazo» deixa de ser
  // cosmética e passa a ter registo próprio, liquidável com saída no caixa.
  db.version(6).stores({
    payables: '++id, purchaseId, supplierId, status, createdAt'
  });

  // v1.10 (Sprint 7/F2) — trilha de inventário: CADA mutação de stock deixa
  // rasto (venda/compra/devolução/estorno/ajuste/edição/entrada inicial).
  // `resultingStock` é o saldo APÓS o movimento — permite mostrar histórico
  // coerente sem backfill mentiroso: a trilha começa honesta na instalação.
  db.version(7).stores({
    stockMovements: '++id, productId, type, createdAt'
  });

  // v1.11 — lockout de segurança persistente em IndexedDB (backup do localStorage)
  db.version(8).stores({
    securityLockouts: 'id'
  });

  window.db = db;

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------

  /** Generates a sequential-looking receipt number, e.g. "MPD-20260815-0007" */
  function generateReceiptNumber(seq) {
    var now = new Date();
    var y = now.getFullYear();
    var m = String(now.getMonth() + 1).padStart(2, '0');
    var d = String(now.getDate()).padStart(2, '0');
    return 'MPD-' + y + m + d + '-' + String(seq).padStart(4, '0');
  }
  window.generateReceiptNumber = generateReceiptNumber;

  /** Generates a simple numeric barcode (EAN-13-like, not check-digit verified). */
  function generateBarcode() {
    var ts = Date.now().toString().slice(-10);
    var rand = Math.floor(Math.random() * 900 + 100);
    return '2' + ts + rand; // starts with 2 = internal use prefix, common retail convention
  }
  window.generateBarcode = generateBarcode;

  /**
   * v1.5 — Variante assíncrona que devolve um código ainda não existente na
   * base (o índice &barcode é único). Tenta até 5 vezes; se todas colidirem
   * (praticamente impossível), devolve o último — a verificação no save do
   * products.js continua como rede de segurança final.
   */
  window.generateUniqueBarcode = function () {
    var attemptsLeft = 5;
    function attempt(lastCode) {
      if (attemptsLeft-- <= 0) return Promise.resolve(lastCode);
      var code = generateBarcode();
      return db.products.where('barcode').equals(code).first().then(function (hit) {
        return hit ? attempt(code) : code;
      });
    }
    return attempt(null);
  };

  /**
   * Hash determinístico (dupla ronda FNV/djb2 com salto fixo) para guardar PINs
   * localmente sem os armazenar em texto claro. Não é criptografia forte — é
   * uma proteção de conveniência num dispositivo offline. Síncrono de propósito
   * para funcionar em qualquer contexto (WebView, file://, browser).
   */
  function hashPin(pin) {
    var salted = 'nexfatura$pin$' + String(pin);
    var a = 5381, b = 52711;
    for (var i = 0; i < salted.length; i++) {
      var c = salted.charCodeAt(i);
      a = (((a << 5) + a) ^ c) >>> 0;          // djb2 xor
      b = ((b ^ c) * 16777619) >>> 0;          // FNV-1a 32-bit
    }
    return ('00000000' + a.toString(16)).slice(-8) + ('00000000' + b.toString(16)).slice(-8);
  }
  window.hashPin = hashPin;

  /** PIN por omissão do utilizador administrador criado automaticamente. */
  window.DEFAULT_ADMIN_PIN = '1234';

  // ---------------------------------------------------------------------
  // Initial seed (only runs once, when the products table is empty)
  // ---------------------------------------------------------------------
  var DEFAULT_CATEGORIES = ['Frutas', 'Bebidas', 'Mercearia', 'Padaria', 'Limpeza'];

  var DEFAULT_PRODUCTS = [
    { name: 'Banana (dúzia)', category: 'Frutas', price: 800, stockQuantity: 40, minStockThreshold: 10 },
    { name: 'Maçã (kg)', category: 'Frutas', price: 1200, stockQuantity: 25, minStockThreshold: 8 },
    { name: 'Laranja (kg)', category: 'Frutas', price: 900, stockQuantity: 30, minStockThreshold: 8 },
    { name: 'Água Mineral 1.5L', category: 'Bebidas', price: 500, stockQuantity: 60, minStockThreshold: 15 },
    { name: 'Coca-Cola 500ml', category: 'Bebidas', price: 650, stockQuantity: 48, minStockThreshold: 12 },
    { name: 'Sumo Pastoso 1L', category: 'Bebidas', price: 1100, stockQuantity: 20, minStockThreshold: 6 },
    { name: 'Arroz 5kg', category: 'Mercearia', price: 4500, stockQuantity: 15, minStockThreshold: 5 },
    { name: 'Óleo Alimentar 1L', category: 'Mercearia', price: 2200, stockQuantity: 18, minStockThreshold: 5 },
    { name: 'Açúcar 1kg', category: 'Mercearia', price: 950, stockQuantity: 22, minStockThreshold: 6 },
    { name: 'Pão (unidade)', category: 'Padaria', price: 100, stockQuantity: 80, minStockThreshold: 20 },
    { name: 'Bolo de Milho (fatia)', category: 'Padaria', price: 350, stockQuantity: 12, minStockThreshold: 4 },
    { name: 'Detergente 500ml', category: 'Limpeza', price: 1300, stockQuantity: 14, minStockThreshold: 4 }
  ];

  var DEFAULT_SETTINGS = {
    id: 1,
    companyName: 'Mini-PDV',
    companyLogo: null, // dataURL (PNG), definido em Definições
    companyNIF: '',
    companyAddress: '',
    companyPhone: '',
    receiptFooter: 'Obrigado pela preferência! Guarde este talão.',
    paperWidth: '58', // '58' (32 colunas) ou '80' (48 colunas)
    paymentExpressNumber: '',
    paymentIBAN: '',
    paymentBankName: '',
    paymentAccountHolder: '',
    defaultPrinterId: null,
    autoBackupEnabled: false,   // v3 — backup automático diário
    lastAutoBackupAt: null,     // v3 — data ISO do último backup automático
    receiptCounter: 0,          // v7 — último nº sequencial usado nos recibos
    themeMode: 'system',        // v1.11 — 'light', 'dark' ou 'system'
    language: 'pt-AO',           // v1.11 — lingua da interface ('pt-AO', 'en')
    branchId: null               // v1.12 — identificador da loja/filial
  };

  var DEFAULT_ADMIN_USER = {
    username: 'Administrador',
    pinHash: hashPin('1234'), // PIN inicial: 1234 — deve ser alterado em Definições → Utilizadores
    role: 'admin',
    active: 1, // 1/0 em vez de boolean: o IndexedDB não indexa valores booleanos
    createdAt: new Date().toISOString()
  };

  db.on('populate', function () {
    // Runs automatically the very first time the database is created.
    // (For a brand-new install this already includes the v2 stores below,
    // since Dexie creates fresh databases directly at the latest schema.)
    DEFAULT_CATEGORIES.forEach(function (name) {
      db.categories.add({ name: name });
    });
    DEFAULT_PRODUCTS.forEach(function (p) {
      db.products.add({
        barcode: generateBarcode(),
        name: p.name,
        category: p.category,
        price: p.price,
        stockQuantity: p.stockQuantity,
        minStockThreshold: p.minStockThreshold,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    });
    db.settings.add(DEFAULT_SETTINGS);
    db.users.add(DEFAULT_ADMIN_USER);
  });

  window.dbReady = db.open().then(function () {
    // v1.6 — as regras vivem em DbUpgrades (testadas fora do browser);
    // a ordem preserva o comportamento original.
    return DbUpgrades.ensureSettingsRow(db);
  }).then(function () {
    return DbUpgrades.ensureAdminUser(db);
  }).then(function () {
    return DbUpgrades.backfillMinStock(db);
  }).then(function () {
    return DbUpgrades.patchMissingSettings(db);
  }).catch(function (err) {
    console.error('Failed to open MiniPDVDB:', err);
    // v1.9 — downgrades são impossíveis no IndexedDB: uma base criada por uma
    // versão NOVA do app nunca abre numa versão VELHA (ex.: OTA revertida ou
    // APK antigo reinstalado por cima). Mensagem clara em vez de «VersionError».
    if (err && err.name === 'VersionError') {
      alert('Esta base de dados foi criada por uma versão mais recente do NexFatura.\n\n' +
        'Instale a versão mais atual do aplicativo para continuar.\n' +
        '(Detalhe técnico: ' + err.message + ')');
    } else {
      alert('Erro crítico ao abrir a base de dados local: ' + err.message);
    }
  });

  /**
   * v1.6 — Regras de arranque/migração extraídas para poderem ser testadas
   * fora do browser (suite node:test com tabelas falsas em memória).
   * Cada função recebe um objeto «db-like» (Dexie real ou o fake dos testes)
   * e é IDEMPOTENTE: pode correr N vezes sem duplicar nem sobrescrever dados.
   */
  window.DbUpgrades = {
    /** Instalações antigas (v1→v2): garante a linha de definições id=1. */
    ensureSettingsRow: function (db) {
      return db.settings.count().then(function (count) {
        if (count === 0) return db.settings.add(DEFAULT_SETTINGS);
      });
    },
    /** Upgrade v2 → v3: instalações antigas não têm utilizadores — cria o admin. */
    ensureAdminUser: function (db) {
      return db.users.count().then(function (count) {
        if (count === 0) return db.users.add(DEFAULT_ADMIN_USER);
      });
    },
    /** v4 — produtos muito antigos podem não ter limiar de stock mínimo. */
    backfillMinStock: function (db) {
      return db.products.filter(function (p) { return p.minStockThreshold === undefined; }).modify({ minStockThreshold: 0 });
    },
    /** Preenche APENAS os campos de definições em falta — nunca toca no que
     *  o utilizador já configurou (NIF, logótipo, papel, etc.). */
    patchMissingSettings: function (db, defaults) {
      defaults = defaults || DEFAULT_SETTINGS;
      return db.settings.get(1).then(function (s) {
        if (!s) return;
        var patch = {};
        Object.keys(defaults).forEach(function (key) {
          if (key === 'id') return;
          if (s[key] === undefined) patch[key] = defaults[key];
        });
        if (Object.keys(patch).length > 0) return db.settings.update(1, patch);
      });
    }
  };

  /** Fusão pura (síncrona) de uma linha de definições com os valores por omissão. */
  window.mergeWithDefaults = function (s, defaults) {
    var merged = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (key) {
      merged[key] = s && s[key] !== undefined ? s[key] : DEFAULT_SETTINGS[key];
    });
    if (s && s.id !== undefined) merged.id = s.id;
    return merged;
  };

  /** Devolve as definições atuais (linha única, id=1), sempre resolvido,
   *  com valores por omissão preenchidos para qualquer campo em falta. */
  window.getSettings = function () {
    return db.settings.get(1).then(function (s) {
      return mergeWithDefaults(s);
    });
  };

  // ---------------------------------------------------------------------
  // Backup / Restauro (exportação e importação completa da base de dados)
  // ---------------------------------------------------------------------
  // v1.10 — stockMovements ENTROU na lista (regra: tabela nova → backup no
  // mesmo commit do schema; import já tolera backups antigos sem a tabela).
  var BACKUP_TABLES = ['products', 'categories', 'sales', 'registerSessions', 'registerMovements', 'settings', 'printers', 'users', 'customers', 'creditTx', 'suppliers', 'purchases', 'payables', 'returns', 'deliveries', 'stockMovements', 'securityLockouts'];

  /** Recolhe todas as tabelas e devolve um objeto pronto a ser convertido em JSON. */
  window.exportBackupData = function () {
    return Promise.all(BACKUP_TABLES.map(function (t) { return db[t].toArray(); })).then(function (results) {
      var data = {};
      BACKUP_TABLES.forEach(function (t, i) { data[t] = results[i]; });
      return {
        app: 'Mini-PDV Offline',
        backupFormatVersion: 1,
        exportedAt: new Date().toISOString(),
        data: data
      };
    });
  };

  /** v1.11 — Calcula SHA-256 do conteudo de um backup para verificacao de integridade. */
  window.computeBackupChecksum = function (backupData) {
    var json = JSON.stringify(backupData);
    // WebCrypto esta disponivel em todos os browsers modernos e Cordova WebView
    var encoder = new TextEncoder();
    var data = encoder.encode(json);
    return crypto.subtle.digest('SHA-256', data).then(function (hashBuffer) {
      var hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    });
  };

  /** v1.11 — Cria backup completo com checksum para uso em pre-import e exportacao melhorada. */
  window.exportBackupWithChecksum = function () {
    return window.exportBackupData().then(function (backup) {
      return window.computeBackupChecksum(backup).then(function (checksum) {
        backup.checksum = checksum;
        return backup;
      });
    });
  };

  /** v1.11 — Restaura um backup previamente exportado. Substitui integralmente o
   *  conteúdo atual das tabelas presentes no ficheiro (as restantes tabelas
   *  não mencionadas no backup mantêm-se intactas). Corre dentro de uma
   *  única transação para que uma falha a meio não deixe a base de dados
   *  num estado inconsistente. */
  window.importBackupData = function (backup) {
    if (!backup || typeof backup !== 'object' || !backup.data) {
      return Promise.reject(new Error('Ficheiro de backup inválido ou corrompido.'));
    }
    var tablesToRestore = BACKUP_TABLES.filter(function (t) { return Array.isArray(backup.data[t]); });
    if (tablesToRestore.length === 0) {
      return Promise.reject(new Error('O ficheiro não contém dados reconhecíveis do Mini-PDV.'));
    }
    // v1.11 — Verificar checksum se presente no backup
    var verifyPromise = Promise.resolve();
    if (backup.checksum) {
      verifyPromise = window.computeBackupChecksum({
        app: backup.app,
        backupFormatVersion: backup.backupFormatVersion,
        exportedAt: backup.exportedAt,
        data: backup.data
      }).then(function (computed) {
        if (computed !== backup.checksum) {
          throw new Error('O ficheiro de backup está corrompido (checksum não confere). Utilize outro backup.');
        }
      });
    }
    return verifyPromise.then(function () {
      return db.transaction('rw', tablesToRestore.map(function (t) { return db[t]; }), function () {
        return tablesToRestore.reduce(function (chain, t) {
          return chain.then(function () {
            return db[t].clear().then(function () { return db[t].bulkAdd(backup.data[t]); });
          });
        }, Promise.resolve());
      });
    });
  };

})(window);
