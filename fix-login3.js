const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Find and fix the escapeHtml function - replace three consecutive ' with '
content = content.replace(
  ".replace(/'/g, ''').replace(/`/g, '&#96;');",
  ".replace(/'/g, ''').replace(/`/g, '&#96;');"
);

fs.writeFileSync(path, content);
console.log('Fixed login.js escapeHtml function');