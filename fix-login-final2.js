const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Find the escapeHtml function and fix the line properly
// The correct HTML entity for single quote is '
const idx = content.indexOf(".replace(/'/g,");
if (idx >= 0) {
  const lineEnd = content.indexOf('\n', idx);
  const line = content.substring(idx, lineEnd);
  console.log('Current line:', line);
  
  // The correct line should use ' for single quote
  const correctedLine = ".replace(/'/g, ''').replace(/`/g, '&#96;');";
  
  content = content.substring(0, idx) + correctedLine + content.substring(lineEnd);
  fs.writeFileSync(path, content);
  console.log('Fixed with correct HTML entity!');
  
  // Verify
  const newContent = fs.readFileSync(path, 'utf8');
  const newIdx = newContent.indexOf(".replace(/'/g,");
  const newLine = newContent.substring(newIdx, newContent.indexOf('\n', newIdx));
  console.log('New line:', newLine);
}