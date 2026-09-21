const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Fix the escapeHtml function - replace the invalid ''' with proper HTML entity
content = content.replace(
  "function escapeHtml(str) {\n    return window.App ? window.App.escapeHtml(str) : String(str)\n      .replace(/&/g, '&').replace(/</g, '<')\n      .replace(/>/g, '>').replace(/\"/g, '\"')\n      .replace(/'/g, '''').replace(/\`/g, '&#96;');\n  }",
  "function escapeHtml(str) {\n    return window.App ? window.App.escapeHtml(str) : String(str)\n      .replace(/&/g, '&').replace(/</g, '<')\n      .replace(/>/g, '>').replace(/\"/g, '\"')\n      .replace(/'/g, ''').replace(/\`/g, '&#96;');\n  }"
);

fs.writeFileSync(path, content);
console.log('Fixed login.js escapeHtml function');