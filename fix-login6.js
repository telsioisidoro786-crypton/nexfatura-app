const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// The problematic line has three consecutive single quotes (char code 39)
// Replace the exact byte sequence: .replace(/'/g, ''').replace
// The three single quotes are bytes 0x27 0x27 0x27

// Find the function and replace the problematic line
const searchBytes = Buffer.from(".replace(/'/g, ''').replace");
const replaceBytes = Buffer.from(".replace(/'/g, ''').replace");

const contentBuffer = Buffer.from(content, 'utf8');
const idx = contentBuffer.indexOf(searchBytes);

if (idx >= 0) {
  console.log('Found at byte index:', idx);
  const newBuffer = Buffer.concat([
    contentBuffer.subarray(0, idx),
    replaceBytes,
    contentBuffer.subarray(idx + searchBytes.length)
  ]);
  fs.writeFileSync(path, newBuffer.toString('utf8'));
  console.log('Fixed using byte replacement');
} else {
  console.log('Search bytes not found, trying alternative');
  // Try with the exact pattern from the file
  const altSearch = ".replace(/'/g, ''').replace";
  const altIdx = content.indexOf(altSearch);
  console.log('Alt index:', altIdx);
  if (altIdx >= 0) {
    content = content.replace(altSearch, ".replace(/'/g, ''').replace");
    fs.writeFileSync(path, content);
    console.log('Fixed using string replace');
  } else {
    console.log('Pattern not found');
  }
}