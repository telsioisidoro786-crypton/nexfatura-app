const fs = require('fs');
const path = 'C:/Users/Administrador/Documents/mini-pdv-offline-www/app-cordova/www/js/login.js';
let content = fs.readFileSync(path, 'utf8');

const oldStr = "  return allowed.indexOf(viewName) !== -1;\n  };\n\n  window.Login = Login;\n\n})(window);";

const newStr = "  return allowed.indexOf(viewName) !== -1;\n  };\n\n  // Export internal functions/constants for testing\n  Login.normalizeRole = normalizeRole;\n  Login.ROLE_META = ROLE_META;\n  Login.ACCESS_BY_ROLE = ACCESS_BY_ROLE;\n\n  window.Login = Login;\n\n})(window);";

if (content.includes(oldStr)) {
  content = content.replace(oldStr, newStr);
  fs.writeFileSync(path, content);
  console.log('Added exports to login.js');
} else {
  console.log('Old string not found');
}