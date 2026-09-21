const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/tests/helpers/env.mjs';
let content = fs.readFileSync(path, 'utf8');

// Fix the escapeHtml function in the App object - replace the problematic ''' with '
content = content.replace(
  ".replace(/'/g, ''').replace(/`/g, '&#96;'),",
  ".replace(/'/g, ''').replace(/`/g, '&#96;'),"
);

fs.writeFileSync(path, content);
console.log('Fixed env.mjs App.escapeHtml');