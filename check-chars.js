const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Find the escapeHtml function
const idx = content.indexOf('function escapeHtml');
if (idx >= 0) {
  const snippet = content.substring(idx, idx + 300);
  console.log('Found at:', idx);
  console.log('Snippet:');
  console.log(snippet);
  // Check character codes
  for (let i = 0; i < snippet.length; i++) {
    const c = snippet[i];
    if (c === "'" || c === '"' || c === '`') {
      console.log('Char at', i, ':', c, 'code:', c.charCodeAt(0).toString(16));
    }
  }
}