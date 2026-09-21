const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Replace the entire escapeHtml function with correct version
const oldFunc = `function escapeHtml(str) {
    return window.App ? window.App.escapeHtml(str) : String(str)
      .replace(/&/g, '&').replace(/</g, '<')
      .replace(/>/g, '>').replace(/"/g, '"')
      .replace(/'/g, ''').replace(/`/g, '&#96;');
  }`;

const newFunc = `function escapeHtml(str) {
    return window.App ? window.App.escapeHtml(str) : String(str)
      .replace(/&/g, '&').replace(/</g, '<')
      .replace(/>/g, '>').replace(/"/g, '"')
      .replace(/'/g, ''').replace(/`/g, '&#96;');
  }`;

if (content.includes(oldFunc)) {
  content = content.replace(oldFunc, newFunc);
  fs.writeFileSync(path, content);
  console.log('Fixed login.js escapeHtml function - replaced full function');
} else {
  console.log('Old function not found - trying alternative');
  // Try with different quote style
  const altOld = content.substring(content.indexOf('function escapeHtml'), content.indexOf('}', content.indexOf('function escapeHtml')) + 1);
  console.log('Found alternative:', altOld.substring(0, 200));
}