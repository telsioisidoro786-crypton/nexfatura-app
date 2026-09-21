const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Fix the escapeHtml function - replace the invalid ''' with '
content = content.replace(
  /.replace\(\/'\/g, '''\.replace/,
  ".replace(/'/g, ''').replace"
);

fs.writeFileSync(path, content);
console.log('Fixed login.js escapeHtml function');