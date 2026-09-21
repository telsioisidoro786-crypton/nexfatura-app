const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// The problematic line: .replace(/'/g, ''').replace
// Three consecutive single quotes (0x27 0x27 0x27) at positions after .replace(/'/g, 
// Need to replace with: .replace(/'/g, ''').replace

const searchBytes = Buffer.from(".replace(/'/g, ''').replace");
const replaceBytes = Buffer.from(".replace(/'/g, ''').replace");

const contentBuffer = Buffer.from(content, 'utf8');
const idx = contentBuffer.indexOf(searchBytes);

if (idx >= 0) {
  console.log('Found at byte index:', idx);
  console.log('Before:', contentBuffer.subarray(idx, idx + 40).toString('utf8'));
  
  const newBuffer = Buffer.concat([
    contentBuffer.subarray(0, idx),
    replaceBytes,
    contentBuffer.subarray(idx + searchBytes.length)
  ]);
  
  fs.writeFileSync(path, newBuffer.toString('utf8'));
  console.log('After:', newBuffer.subarray(idx, idx + 40).toString('utf8'));
  console.log('Fixed!');
} else {
  console.log('Not found');
}