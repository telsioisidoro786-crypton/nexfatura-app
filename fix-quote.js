const fs = require('fs');
const file = 'C:\\Users\\Administrador\\Documents\\mini-pdv-offline-www\\app-cordova\\www\\js\\app.js';
let content = fs.readFileSync(file, 'utf8');
// Fix the escaped single quote in escapeHtml: .replace(/'/g, ''') -> .replace(/'/g, '\'')
content = content.replace(".replace(/'/g, ''')", ".replace(/'/g, '\\'')");
fs.writeFileSync(file, content, 'utf8');
console.log('Fixed!');