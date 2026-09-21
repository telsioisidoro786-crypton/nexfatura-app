const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Fix the line properly: .replace(/'/g, ''').replace(/`/g, '&#96;');
// Should become: .replace(/'/g, ''').replace(/`/g, '&#96;');

const searchStr = ".replace(/'/g, ').replace&#96;');";
const replaceStr = ".replace(/'/g, ''').replace(/`/g, '&#96;');";

const idx = content.indexOf(searchStr);

if (idx >= 0) {
  console.log('Found at index:', idx);
  console.log('Before:', content.substring(idx, idx + 60));
  
  content = content.substring(0, idx) + replaceStr + content.substring(idx + searchStr.length);
  fs.writeFileSync(path, content);
  
  console.log('After:', content.substring(idx, idx + 60));
  console.log('Fixed!');
} else {
  console.log('Pattern not found');
  // Try to find the current state
  const altIdx = content.indexOf(".replace(/'/g,");
  if (altIdx >= 0) {
    console.log('Context at altIdx:', content.substring(altIdx, altIdx + 80));
  }
}