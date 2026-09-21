const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// The problematic line has: .replace(/'/g, ''').replace
// The three ' are literal single quotes (0x27 0x27 0x27)
// Need to replace with: .replace(/'/g, ''').replace

const searchBytes = Buffer.from(".replace(/'/g, ''').replace");
const replaceBytes = Buffer.from(".replace(/'/g, ''').replace");

const contentBuffer = Buffer.from(content, 'utf8');
const idx = contentBuffer.indexOf(searchBytes);

if (idx >= 0) {
  console.log('Found at byte index:', idx);
  console.log('Before bytes:', contentBuffer.subarray(idx, idx + searchBytes.length).toString('hex'));
  
  const newBuffer = Buffer.concat([
    contentBuffer.subarray(0, idx),
    replaceBytes,
    contentBuffer.subarray(idx + searchBytes.length)
  ]);
  
  fs.writeFileSync(path, newBuffer.toString('utf8'));
  console.log('After bytes:', newBuffer.subarray(idx, idx + replaceBytes.length).toString('hex'));
  console.log('Fixed!');
} else {
  console.log('Search pattern not found');
}