const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/tests/helpers/env.mjs';
let content = fs.readFileSync(path, 'utf8');

// Find the App.escapeHtml function and replace the problematic line
const idx = content.indexOf("escapeHtml: (str) =>");
if (idx >= 0) {
  const endIdx = content.indexOf("},", idx);
  if (endIdx >= 0) {
    // Build the replacement using string concatenation to avoid quote issues
    const replacement = "escapeHtml: (str) => String(str === null || str === undefined ? '' : str)\n" +
      "        .replace(/&/g, '&')\n" +
      "        .replace(/</g, '<')\n" +
      "        .replace(/>/g, '>')\n" +
      "        .replace(/\"/g, '\"')\n" +
      "        .replace(/'/g, '&' + '#' + '39;')\n" +
      "        .replace(/`/g, '&#96;'),";
    
    content = content.substring(0, idx) + replacement + content.substring(endIdx + 2);
    fs.writeFileSync(path, content);
    console.log('Fixed env.mjs App.escapeHtml using string concatenation');
  }
}