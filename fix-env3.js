const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/tests/helpers/env.mjs';
let content = fs.readFileSync(path, 'utf8');

// Find the App object and replace the escapeHtml line
const searchStr = ".replace(/'/g, ''').replace(/`/g, '&#96;'),";
const replaceStr = ".replace(/'/g, ''').replace(/`/g, '&#96;'),";

const idx = content.indexOf(searchStr);
if (idx >= 0) {
  // The issue is that the string literal itself has three single quotes
  // We need to use a different approach - replace the entire escapeHtml function
  const oldFunc = `escapeHtml: (str) => String(str === null || str === undefined ? '' : str)
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"')
        .replace(/'/g, ''')
        .replace(/`/g, '&#96;'),`;
  
  const newFunc = `escapeHtml: (str) => String(str === null || str === undefined ? '' : str)
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"')
        .replace(/'/g, ''')
        .replace(/`/g, '&#96;'),`;
  
  // Actually, the issue is that the string literal itself has three single quotes
  // Let's use a different approach - use the HTML entity in the source
  
  // Find the App.escapeHtml function
  const appIdx = content.indexOf('escapeHtml: (str) =>');
  if (appIdx >= 0) {
    const endIdx = content.indexOf('},', appIdx);
    if (endIdx >= 0) {
      // Replace the whole function
      const newEscapeHtml = `escapeHtml: (str) => String(str === null || str === undefined ? '' : str)
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"')
        .replace(/'/g, '&' + '#' + '39;')
        .replace(/`/g, '&#96;'),`;
      
      content = content.substring(0, appIdx) + newEscapeHtml + content.substring(endIdx + 2);
      fs.writeFileSync(path, content);
      console.log('Fixed using HTML entity');
    }
  }
} else {
  console.log('Pattern not found, trying alternative');
  // Try to find the exact line
  const idx = content.indexOf(".replace(/'/g, ''').replace");
  console.log('Index:', idx);
  if (idx >= 0) {
    console.log('Context:', content.substring(idx, idx + 60));
  }
}