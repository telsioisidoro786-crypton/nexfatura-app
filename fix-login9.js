const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// The problematic line has: .replace(/'/g, ''').replace
// Three consecutive single quotes (0x27 0x27 0x27) 
// Need to replace with: .replace(/'/g, ''').replace

const searchStr = ".replace(/'/g, ''').replace";
const replaceStr = ".replace(/'/g, ''').replace";

const idx = content.indexOf(searchStr);

if (idx >= 0) {
  console.log('Found at index:', idx);
  console.log('Before:', content.substring(idx, idx + 50));
  
  content = content.substring(0, idx) + replaceStr + content.substring(idx + searchStr.length);
  fs.writeFileSync(path, content);
  
  console.log('After:', content.substring(idx, idx + 50));
  console.log('Fixed!');
} else {
  console.log('Search pattern not found');
}