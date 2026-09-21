const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// The problematic line: .replace(/'/g, ''').replace
// Three consecutive single quotes (char code 39)
// Need to replace with: .replace(/'/g, ''').replace
// Where the replacement is the HTML entity for single quote: '

const searchStr = ".replace(/'/g, ''').replace";
const replaceStr = ".replace(/'/g, ''').replace".replace("'''", "\u0026#39;");

console.log('Replace str:', replaceStr);
console.log('Replace str codes:', [...replaceStr].map(c => c.charCodeAt(0).toString(16)));

const idx = content.indexOf(".replace(/'/g, ''').replace");

if (idx >= 0) {
  console.log('Found at index:', idx);
  console.log('Before:', content.substring(idx, idx + 50));
  
  content = content.substring(0, idx) + replaceStr + content.substring(idx + 35);
  fs.writeFileSync(path, content);
  
  console.log('After:', content.substring(idx, idx + 50));
  console.log('Fixed!');
} else {
  console.log('Pattern not found at expected location');
  // Try to find it
  const altIdx = content.indexOf(".replace(/'/g,");
  console.log('Alt index:', altIdx);
  if (altIdx >= 0) {
    console.log('Context:', content.substring(altIdx, altIdx + 60));
  }
}