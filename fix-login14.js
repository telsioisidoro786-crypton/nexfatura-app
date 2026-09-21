const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

// Find the exact bytes around the problematic area
const idx = content.indexOf(".replace(/'/g,");
if (idx >= 0) {
  const context = content.substring(idx, idx + 60);
  console.log('Context:', JSON.stringify(context));
  console.log('Context codes:', [...context].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join(' '));
  
  // Now replace from that index
  // We want to replace from idx to the end of the line
  const lineEnd = content.indexOf('\n', idx);
  const line = content.substring(idx, lineEnd);
  console.log('Full line:', line);
  
  // Create the corrected line
  const correctedLine = ".replace(/'/g, ''').replace(/`/g, '&#96;');";
  
  content = content.substring(0, idx) + correctedLine + content.substring(lineEnd);
  fs.writeFileSync(path, content);
  console.log('Fixed the line!');
}