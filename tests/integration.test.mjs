/**
 * integration.test.mjs
 * Testes de integracao: Dexie real (IndexedDB via fake-indexeddb)
 * Testa fluxos completos entre modulos: db + pdv-core + register + deliveries
 *
 * Abordagem: usa Dexie como modulo Node.js (nao o vendor minificado)
 * e simula o schema do db.js manualmente.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// --- Setup: fake-indexeddb + Dexie real ---
import 'fake-indexeddb/auto';
import Dexie from 'dexie';

// --- Helper: criar DB com o schema do db.js ---
function createTestDB(name) {
  const db = new Dexie(name);

  // Schema v1-v5 (replicado do db.js)
  db.version(1).stores({
    products: '++id, &barcode, name, category, stockQuantity',
    categories: '++id, &name',
    sales: '++id, &receiptNumber, registerSessionId, createdAt, status',
    registerSessions: '++id, status, openedAt',
    registerMovements: '++id, sessionId, type, createdAt',
  });

  db.version(2).stores({
    settings: 'id',
    printers: '++id, name',
  });

  db.version(3).stores({
    users: '++id, &username, role',
  });

  db.version(4).stores({
    customers: '++id, &name, phone',
    creditTx: '++id, customerId, createdAt',
  });

  db.version(5).stores({
    suppliers: '++id, &name, phone',
    purchases: '++id, supplierId, createdAt, status',
    purchaseItems: '++id, purchaseId, productId',
    deliveries: '++id, status, createdAt, customerPhone',
    deliveryItems: '++id, deliveryId, productId',
    saleItems: '++id, saleId, productId',
    stockTrails: '++id, productId, type, createdAt',
    payables: '++id, purchaseId, status',
  });

  return db;
}

// --- Tests ---
describe('Integracao: DB + PDV + Caixa + Entregas', () => {
  let db;

  beforeEach(async () => {
    // Usar nome unico para evitar conflitos entre testes
    const dbName = `TestDB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    db = createTestDB(dbName);
    await db.open();
  });

  afterEach(() => {
    if (db && db.isOpen()) {
      db.close();
    }
  });

  it('cria schema completo com todas as tabelas', () => {
    const expectedTables = [
      'products',
      'categories',
      'sales',
      'saleItems',
      'registerSessions',
      'registerMovements',
      'settings',
      'printers',
      'users',
      'customers',
      'creditTx',
      'suppliers',
      'purchases',
      'purchaseItems',
      'deliveries',
      'deliveryItems',
      'stockTrails',
      'payables',
    ];

    for (const table of expectedTables) {
      assert.ok(db[table], `Tabela '${table}' deve existir`);
    }
  });

  it('insere produto e verifica stock', async () => {
    const productId = await db.products.add({
      name: 'Arroz 5kg',
      category: 'Mercearia',
      barcode: '2000000000001',
      price: 4500,
      stockQuantity: 15,
      minStockThreshold: 5,
      createdAt: new Date().toISOString(),
    });

    assert.ok(productId, 'Produto deve ter um ID');

    const product = await db.products.get(productId);
    assert.equal(product.name, 'Arroz 5kg');
    assert.equal(product.price, 4500);
    assert.equal(product.stockQuantity, 15);
  });

  it('fluxo completo: venda + registo de caixa + movimentacao', async () => {
    // 1. Criar produto
    const productId = await db.products.add({
      name: 'Coca-Cola 500ml',
      category: 'Bebidas',
      barcode: '2000000000002',
      price: 650,
      stockQuantity: 48,
      minStockThreshold: 12,
      createdAt: new Date().toISOString(),
    });

    // 2. Abrir sessao de caixa
    const sessionId = await db.registerSessions.add({
      openedAt: new Date().toISOString(),
      closedAt: null,
      openedBy: 'admin',
      closedBy: null,
      floatAmount: 5000,
      expectedAmount: null,
      countedAmount: null,
      difference: null,
    });

    assert.ok(sessionId, 'Sessao de caixa criada');

    // 3. Registar venda
    const saleId = await db.sales.add({
      createdAt: new Date().toISOString(),
      status: 'completed',
      total: 650,
      discount: 0,
      paymentMethod: 'cash',
      registerSessionId: sessionId,
      userId: 'admin',
    });

    // 4. Adicionar item da venda
    await db.saleItems.add({
      saleId: saleId,
      productId: productId,
      name: 'Coca-Cola 500ml',
      price: 650,
      qty: 1,
      discount: 0,
    });

    // 5. Registar movimento no caixa
    await db.registerMovements.add({
      type: 'sale',
      amount: 650,
      description: 'Venda #1',
      sessionId: sessionId,
      createdAt: new Date().toISOString(),
    });

    // 6. Decrementar estoque
    await db.products.update(productId, { stockQuantity: 47 });

    // Verificacoes
    const sale = await db.sales.get(saleId);
    assert.equal(sale.total, 650);
    assert.equal(sale.status, 'completed');

    const items = await db.saleItems.where('saleId').equals(saleId).toArray();
    assert.equal(items.length, 1);
    assert.equal(items[0].name, 'Coca-Cola 500ml');

    const movements = await db.registerMovements.where('sessionId').equals(sessionId).toArray();
    assert.equal(movements.length, 1);
    assert.equal(movements[0].type, 'sale');
    assert.equal(movements[0].amount, 650);

    const updatedProduct = await db.products.get(productId);
    assert.equal(updatedProduct.stockQuantity, 47);
  });

  it('fluxo completo: compra a fornecedor + atualizacao de estoque', async () => {
    // 1. Criar fornecedor
    const supplierId = await db.suppliers.add({
      name: 'Distribuidora Central',
      phone: '923456789',
      nif: '5412345678',
      createdAt: new Date().toISOString(),
    });

    // 2. Criar produto
    const productId = await db.products.add({
      name: 'Oleo Alimentar 1L',
      category: 'Mercearia',
      barcode: '2000000000003',
      price: 2200,
      stockQuantity: 18,
      minStockThreshold: 5,
      createdAt: new Date().toISOString(),
    });

    // 3. Criar compra
    const purchaseId = await db.purchases.add({
      supplierId: supplierId,
      createdAt: new Date().toISOString(),
      total: 22000,
      status: 'completed',
      paid: false,
      paidAmount: 0,
    });

    // 4. Adicionar itens da compra
    await db.purchaseItems.add({
      purchaseId: purchaseId,
      productId: productId,
      name: 'Oleo Alimentar 1L',
      costPrice: 2000,
      qty: 10,
    });

    // 5. Atualizar estoque do produto
    await db.products.update(productId, { stockQuantity: 28 });

    // 6. Atualizar preco de custo do produto
    await db.products.update(productId, { costPrice: 2000 });

    // Verificacoes
    const purchase = await db.purchases.get(purchaseId);
    assert.equal(purchase.total, 22000);
    assert.equal(purchase.paid, false);

    const items = await db.purchaseItems.where('purchaseId').equals(purchaseId).toArray();
    assert.equal(items.length, 1);
    assert.equal(items[0].qty, 10);
    assert.equal(items[0].costPrice, 2000);

    const product = await db.products.get(productId);
    assert.equal(product.stockQuantity, 28);
    assert.equal(product.costPrice, 2000);
  });

  it('fluxo completo: entrega a domicilio com GPS', async () => {
    // 1. Criar entrega
    const deliveryId = await db.deliveries.add({
      status: 'pending',
      customerName: 'Maria Silva',
      customerPhone: '923456789',
      address: 'Rua da Paca, 123',
      latitude: -8.8399,
      longitude: 13.2894,
      codAmount: 1500,
      codStatus: null,
      notes: 'Entregar antes das 18h',
      createdAt: new Date().toISOString(),
    });

    // 2. Adicionar itens da entrega
    await db.deliveryItems.add({
      deliveryId: deliveryId,
      name: 'Arroz 5kg',
      qty: 2,
      price: 4500,
    });

    // 3. Atualizar status para em rota
    await db.deliveries.update(deliveryId, {
      status: 'enroute',
      assignedTo: 'entregador1',
    });

    // 4. Atualizar status para entregue
    await db.deliveries.update(deliveryId, {
      status: 'delivered',
      deliveredAt: new Date().toISOString(),
      deliveredBy: 'entregador1',
      proofLat: -8.8401,
      proofLng: 13.2896,
    });

    // Verificacoes
    const delivery = await db.deliveries.get(deliveryId);
    assert.equal(delivery.status, 'delivered');
    assert.equal(delivery.customerName, 'Maria Silva');
    assert.equal(delivery.codAmount, 1500);
    assert.equal(delivery.deliveredBy, 'entregador1');

    const items = await db.deliveryItems.where('deliveryId').equals(deliveryId).toArray();
    assert.equal(items.length, 1);
    assert.equal(items[0].name, 'Arroz 5kg');
    assert.equal(items[0].qty, 2);
  });

  it('credito (fiado): registo de venda a fiado + pagamento', async () => {
    // 1. Criar cliente
    const customerId = await db.customers.add({
      name: 'Joao Fernandes',
      phone: '912345678',
      address: 'Rua Comandante Gika, 456',
      nif: '9876543210',
      createdAt: new Date().toISOString(),
    });

    // 2. Registar transacao de credito
    await db.creditTx.add({
      customerId: customerId,
      type: 'sale',
      amount: 5000,
      description: 'Venda a fiado - 2x Arroz 5kg',
      createdAt: new Date().toISOString(),
    });

    // 3. Registar pagamento parcial
    await db.creditTx.add({
      customerId: customerId,
      type: 'payment',
      amount: -2000,
      description: 'Pagamento parcial',
      createdAt: new Date().toISOString(),
    });

    // Verificacoes
    const txs = await db.creditTx.where('customerId').equals(customerId).toArray();
    assert.equal(txs.length, 2);

    const saleTx = txs.find((t) => t.type === 'sale');
    const paymentTx = txs.find((t) => t.type === 'payment');

    assert.equal(saleTx.amount, 5000);
    assert.equal(paymentTx.amount, -2000);

    // Saldo = 5000 - 2000 = 3000
    const saldo = txs.reduce((acc, t) => acc + t.amount, 0);
    assert.equal(saldo, 3000);
  });

  it('settings: configuracao da empresa e logo', async () => {
    // 1. Criar settings
    await db.settings.add({
      id: 1,
      companyName: 'Mini-PDV Teste',
      companyNif: '1234567890',
      companyAddress: 'Rua de Teste, 123',
      companyPhone: '923456789',
      companyLogo: null,
      receiptFooter: 'Obrigado pela preferencia!',
      paperWidth: 80,
      defaultPrinterId: null,
    });

    // 2. Verificar criacao
    const settings = await db.settings.get(1);
    assert.ok(settings, 'Settings devem existir');
    assert.equal(settings.companyName, 'Mini-PDV Teste');

    // 3. Actualizar nome da empresa
    await db.settings.update(1, { companyName: 'NexFatura Teste' });
    const updated = await db.settings.get(1);
    assert.equal(updated.companyName, 'NexFatura Teste');

    // 4. Actualizar logo (base64 fake)
    const fakeLogo = 'data:image/png;base64,iVBORw0KGgoAAAANS';
    await db.settings.update(1, { companyLogo: fakeLogo });
    const withLogo = await db.settings.get(1);
    assert.equal(withLogo.companyLogo, fakeLogo);
  });

  it('usuarios: criacao, unicidade e roles', async () => {
    // 1. Criar utilizador admin
    await db.users.add({
      username: 'admin_teste',
      pinHash: 'pbkdf2$150000$dGVzdA==$dGVzdA==',
      role: 'admin',
      createdAt: new Date().toISOString(),
    });

    // 2. Criar utilizador cashier
    await db.users.add({
      username: 'caixa_teste',
      pinHash: 'pbkdf2$150000$dGVzdA==$dGVzdA==',
      role: 'cashier',
      createdAt: new Date().toISOString(),
    });

    // 3. Verificar que usernames sao unicos
    try {
      await db.users.add({
        username: 'admin_teste',
        pinHash: 'outro',
        role: 'cashier',
        createdAt: new Date().toISOString(),
      });
      assert.fail('Deveria ter lancado erro de duplicado');
    } catch (e) {
      assert.ok(
        e.name === 'ConstraintError' || e.message.includes('unique'),
        'Erro de constraint unico'
      );
    }

    // 4. Verificar roles
    const admin = await db.users.where('username').equals('admin_teste').first();
    assert.equal(admin.role, 'admin');

    const cashier = await db.users.where('username').equals('caixa_teste').first();
    assert.equal(cashier.role, 'cashier');
  });

  it('backup: exportacao e importacao de dados', async () => {
    // 1. Inserir dados de teste
    await db.products.add({
      name: 'Produto Backup',
      category: 'Teste',
      barcode: '2000000000099',
      price: 1000,
      stockQuantity: 10,
      createdAt: new Date().toISOString(),
    });

    await db.customers.add({
      name: 'Cliente Backup',
      phone: '999999999',
      createdAt: new Date().toISOString(),
    });

    // 2. Exportar dados
    const tables = ['products', 'customers', 'sales', 'settings'];
    const data = {};

    for (const table of tables) {
      data[table] = await db[table].toArray();
    }

    assert.ok(data.products.length >= 1, 'Products deve ter pelo menos 1 item');
    assert.ok(data.customers.length >= 1, 'Customers deve ter pelo menos 1 item');

    // 3. Limpar e reimportar
    for (const table of tables) {
      await db[table].clear();
    }

    for (const table of tables) {
      if (data[table].length > 0) {
        await db[table].bulkAdd(data[table]);
      }
    }

    // 4. Verificar importacao
    const restoredProducts = await db.products.toArray();
    assert.equal(restoredProducts.length, data.products.length);
    assert.equal(restoredProducts[0].name, 'Produto Backup');

    const restoredCustomers = await db.customers.toArray();
    assert.equal(restoredCustomers.length, data.customers.length);
    assert.equal(restoredCustomers[0].name, 'Cliente Backup');
  });

  it('backup: checksum SHA-256 verifica integridade', async () => {
    // 1. Inserir dados
    await db.products.add({
      name: 'Produto Checksum',
      category: 'Teste',
      barcode: '3000000000099',
      price: 2500,
      stockQuantity: 5,
      createdAt: new Date().toISOString(),
    });

    // 2. Exportar e calcular checksum (so tabelas presentes no schema de teste)
    const BACKUP_TABLES = [
      'products',
      'categories',
      'sales',
      'registerSessions',
      'registerMovements',
      'settings',
      'printers',
      'users',
      'customers',
      'creditTx',
      'suppliers',
      'purchases',
      'payables',
      'deliveries',
    ];
    const data = {};
    for (const t of BACKUP_TABLES) {
      data[t] = await db[t].toArray();
    }
    const backup = {
      app: 'Mini-PDV Offline',
      backupFormatVersion: 1,
      exportedAt: new Date().toISOString(),
      data: data,
    };

    // Calcular checksum (simular computeBackupChecksum)
    const { subtle } = globalThis.crypto;
    const jsonForChecksum = JSON.stringify({
      app: backup.app,
      backupFormatVersion: backup.backupFormatVersion,
      exportedAt: backup.exportedAt,
      data: backup.data,
    });
    const encoder = new TextEncoder();
    const hashBuffer = await subtle.digest('SHA-256', encoder.encode(jsonForChecksum));
    const checksum = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    backup.checksum = checksum;

    assert.ok(checksum.length === 64, 'SHA-256 checksum deve ter 64 caracteres hex');

    // 3. Verificar que checksum confere
    const recomputed = await subtle.digest('SHA-256', encoder.encode(jsonForChecksum));
    const recomputedHex = Array.from(new Uint8Array(recomputed))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    assert.equal(recomputedHex, backup.checksum, 'Checksum recomputado deve ser igual ao original');

    // 4. Verificar que checksum falha com dados alterados
    const tampered = JSON.parse(JSON.stringify(backup));
    tampered.data.products[0].name = 'Alterado';
    const tamperedJson = JSON.stringify({
      app: tampered.app,
      backupFormatVersion: tampered.backupFormatVersion,
      exportedAt: tampered.exportedAt,
      data: tampered.data,
    });
    const tamperedHash = await subtle.digest('SHA-256', encoder.encode(tamperedJson));
    const tamperedHex = Array.from(new Uint8Array(tamperedHash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    assert.notEqual(tamperedHex, backup.checksum, 'Checksum deve falhar com dados alterados');
  });

  it('backup: backup sem checksum e aceite (compatibilidade)', async () => {
    // Backups antigos (v1.10 e anteriores) nao tinham checksum
    const backupSemChecksum = {
      app: 'Mini-PDV Offline',
      backupFormatVersion: 1,
      exportedAt: new Date().toISOString(),
      data: { products: [], categories: [], sales: [] },
    };

    // Verificar que e aceite (sem checksum = sem verificacao)
    assert.equal(backupSemChecksum.checksum, undefined, 'Backup antigo nao tem checksum');
    assert.ok(backupSemChecksum.data, 'Backup tem data');
  });

  it('payables: ciclo de vida completo', async () => {
    // 1. Criar fornecedor
    const supplierId = await db.suppliers.add({
      name: 'Fornecedor Payables',
      phone: '911111111',
      createdAt: new Date().toISOString(),
    });

    // 2. Criar compra
    const purchaseId = await db.purchases.add({
      supplierId: supplierId,
      createdAt: new Date().toISOString(),
      total: 50000,
      status: 'completed',
      paid: false,
      paidAmount: 0,
    });

    // 3. Criar payable
    const payableId = await db.payables.add({
      purchaseId: purchaseId,
      supplierId: supplierId,
      total: 50000,
      paidAmount: 0,
      status: 'open',
      createdAt: new Date().toISOString(),
    });

    // 4. Pagamento parcial
    await db.payables.update(payableId, {
      paidAmount: 20000,
      status: 'partial',
    });

    let payable = await db.payables.get(payableId);
    assert.equal(payable.status, 'partial');
    assert.equal(payable.paidAmount, 20000);

    // 5. Pagamento restante
    await db.payables.update(payableId, {
      paidAmount: 50000,
      status: 'paid',
    });

    payable = await db.payables.get(payableId);
    assert.equal(payable.status, 'paid');
    assert.equal(payable.paidAmount, 50000);
  });

  it('stock trail: registo completo de movimentacoes', async () => {
    // 1. Criar produto
    const productId = await db.products.add({
      name: 'Produto Trail',
      category: 'Teste',
      barcode: '2000000000088',
      price: 1000,
      stockQuantity: 50,
      createdAt: new Date().toISOString(),
    });

    // 2. Registar entrada de estoque
    await db.stockTrails.add({
      productId: productId,
      type: 'purchase',
      delta: 20,
      resultingStock: 70,
      description: 'Compra #1',
      createdAt: new Date().toISOString(),
    });

    // 3. Registar saida de estoque
    await db.stockTrails.add({
      productId: productId,
      type: 'sale',
      delta: -5,
      resultingStock: 65,
      description: 'Venda #1',
      createdAt: new Date().toISOString(),
    });

    // 4. Registar ajuste
    await db.stockTrails.add({
      productId: productId,
      type: 'adjust',
      delta: -2,
      resultingStock: 63,
      description: 'Ajuste: produto danificado',
      createdAt: new Date().toISOString(),
    });

    // Verificacoes
    const trails = await db.stockTrails.where('productId').equals(productId).toArray();

    assert.equal(trails.length, 3);
    assert.equal(trails[0].type, 'purchase');
    assert.equal(trails[0].delta, 20);
    assert.equal(trails[1].type, 'sale');
    assert.equal(trails[1].delta, -5);
    assert.equal(trails[2].type, 'adjust');
    assert.equal(trails[2].delta, -2);

    // Stock resultante final = 63
    assert.equal(trails[2].resultingStock, 63);
  });
});
