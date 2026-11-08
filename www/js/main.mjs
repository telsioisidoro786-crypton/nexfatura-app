/**
 * main.mjs — Entry point para Rollup bundle
 * IMPORTANTE: Ordem de imports deve respeitar dependências
 * Cada módulo exporta suas funções/classes e mantém window.X para compatibilidade
 */

// 0. Boot early (error handlers, loading API) — precisa rodar primeiro
import './boot-early.mjs';

// 1. Database (base para tudo)
import './db.js';

// 2. Security (usado por login, auth, settings)
import './security.js';

// 3. Print Queue (usado por printer.js)
import './print-queue.js';

// 4. Printer (depende de PrintQueue)
import './printer.js';

// 5. Crash Reporter (independente, inicializado cedo)
import './crash-reporter.js';

// 6. App (Router, utils globais, depende de db, crash-reporter)
import './app.js';

// 7. PDV Core (lógica pura, testável, sem DOM)
import './pdv-core.js';

// 8. PDV UI (depende de App, PdvCore, db, Printer)
import './pdv.js';

// 9. Products (depende de App, db, Printer, JsBarcode)
import './products.js';

// 10. Register (depende de App, db)
import './register.js';

// 11. Customers (depende de App, db)
import './customers.js';

// 12. Purchases (depende de App, db, Printer)
import './purchases.js';

// 13. Offline Map — carregado via script tag no index.html (evita tree-shaking agressivo do Rollup)

// 14. Deliveries (depende de App, db, OfflineMap, Customers, PdvCore)
import './deliveries.js';

// 15. PDF Generator (independente)
import './pdf.js';

// 16. Reports (depende de App, db, PDF, PdvCore)
import './reports.js';

// 17. Settings (depende de App, db, Printer, PrintQueue)
import './settings.js';

// 18. i18n (independente)
import './i18n.js';

// 19. Auth (depende de App, db, Security, Login)
import './auth.js';

// 20. Login (depende de App, db, Security)
import './login.js';

// Inicialização final - chamar boot() e disparar evento de pronto
import { boot } from './app.js';

// Usar OfflineMap importado para evitar tree-shaking (deliveries.js usa window.OfflineMap)
if (typeof window !== 'undefined') {
  window.OfflineMap = OfflineMap;
  boot().catch(function (err) {
    console.error('[main] Boot falhou:', err);
  });
  window.dispatchEvent(new CustomEvent('nexfatura:bundle:ready'));
}

export {};
