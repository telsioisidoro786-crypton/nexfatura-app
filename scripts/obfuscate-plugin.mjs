/**
 * obfuscate-plugin.mjs — Plugin Rollup para ofuscação básica de strings (v3)
 *
 * Abordagem MUITO conservadora:
 *  - Só ofusca strings que são ARGUMENTOS DE FUNÇÃO (dentro de parênteses
 *    após identificador(), ex: App.toast("mensagem"), App.t("chave"))
 *  - NUNCA ofusca chaves de objeto, propriedades, caminhos de import, regex,
 *    template literals ou strings curtas
 *  - Só ofusca strings com 6+ caracteres
 *  - Reutiliza o mesmo índice para strings repetidas
 */

function obfuscateStrings(options = {}) {
  const threshold = options.threshold || 6;
  const stringPool = [];
  const stringMap = new Map();

  function shouldExclude(content) {
    // Identificadores simples, booleanos, números, unidades
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(content)
      || /^(true|false|null|undefined|NaN|Infinity)$/.test(content)
      || /^(px|em|rem|%|s|ms)$/.test(content)
      || /^\d+(\.\d+)?$/.test(content); // número puro
  }

  function obfuscateString(content) {
    if (content.length < threshold) return null;
    if (shouldExclude(content)) return null;
    if (stringMap.has(content)) return `_s(${stringMap.get(content)})`;

    const index = stringPool.length;
    stringPool.push(content);
    stringMap.set(content, index);
    return `_s(${index})`;
  }

  return {
    name: 'obfuscate-strings',

    transform(code, id) {
      if (id.includes('node_modules/')) return null;
      if (id.includes('vendor/') || id.includes('.min.js')) return null;
      if (!id.includes('www')) return null;

      // Encontrar strings que são argumentos de função:
      // padrão: identificador ( 'string' )
      // A string deve estar diretamente dentro de parênteses após um identificador
      const regex = /(['"])(?:(?=(\\?))\2.)*?\1/g;
      const matches = [];
      let m;

      while ((m = regex.exec(code)) !== null) {
        const full = m[0];
        const content = full.slice(1, -1);
        const charBefore = code[m.index - 1] || '';
        const charAfter = code[m.index + full.length] || '';

        // Pular template literals e já ofuscados
        if (full.startsWith('`')) continue;
        if (content.startsWith('_s(')) continue;

        // Só ofuscar se estiver dentro de parênteses de chamada de função:
        // charBefore deve ser '(' ou ',' ou espaço após '(' ou ','
        const isFunctionArg = charBefore === '(' || charBefore === ','
          || (charBefore === ' ' && code[m.index - 2] === '(')
          || (charBefore === ' ' && code[m.index - 2] === ',');

        if (!isFunctionArg) continue;

        // NUNCA ofuscar chaves de objeto: se depois da string vem ':',
        // é uma propriedade (ex.: 'stroke-width': 2). Ofuscá-la gera
        // `_s(0): 2` → SyntaxError no Rollup.
        const depois = code.slice(m.index + full.length).match(/^\s*:/);
        if (depois) continue;

        // Só ofuscar strings com tamanho suficiente
        if (content.length < threshold) continue;

        // Não ofuscar identificadores simples
        if (shouldExclude(content)) continue;

        const replacement = `_s(${stringPool.length})`;
        stringPool.push(content);
        stringMap.set(content, stringPool.length - 1);

        matches.push({
          start: m.index,
          end: m.index + full.length,
          replacement,
        });
      }

      if (matches.length === 0) return null;

      // Aplicar substituições de trás para frente
      let result = code;
      for (let i = matches.length - 1; i >= 0; i--) {
        const { start, end, replacement } = matches[i];
        result = result.slice(0, start) + replacement + result.slice(end);
      }

      return { code: result, map: null };
    },

    renderChunk(code, chunk) {
      if (stringPool.length === 0) {
        return {
          code: `// --- OBFUSCATE DEBUG: pool empty ---\n${code}`,
          map: null,
        };
      }

      const poolJson = JSON.stringify(stringPool);

      const preamble = `
// --- String Obfuscation Pool (proteção contra leitura direta) ---
(function(){
  var _pool = ${poolJson};
  window._s = function(i){ return _pool[i] != null ? _pool[i] : ''; };
})();
`;

      return {
        code: preamble + code,
        map: null,
      };
    },
  };
}

export default obfuscateStrings;
