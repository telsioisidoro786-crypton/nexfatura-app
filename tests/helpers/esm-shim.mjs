/**
 * esm-shim.mjs — Converte sintaxe ESM (`export`) para atribuições window.
 *
 * O app.js foi migrado para ESM (`export function boot()` / `export { App }`),
 * enquanto os restantes módulos www/js continuam IIFE. Os loaders de teste
 * (env.mjs sandbox vm, coverage-loader CJS/require) usam esta função para
 * carregar ambos os estilos no mesmo harness.
 *
 * A saída mantém o código executável igual e acrescenta, no fim, atribuições
 * `window['nome'] = nome` para cada export — imitando o comportamento de
 * `import` no app de produção.
 */

export function stripEsmExports(code) {
  const names = [];
  let out = code.replace(/\bexport\s+async\s+function\s+(\w+)/g, (m, name) => {
    names.push(name);
    return `async function ${name}`;
  });
  out = out.replace(/\bexport\s+function\s+(\w+)/g, (m, name) => {
    names.push(name);
    return `function ${name}`;
  });
  out = out.replace(/\bexport\s+(const|let|var|class)\s+(\w+)/g, (m, kind, name) => {
    names.push(name);
    return `${kind} ${name}`;
  });
  out = out.replace(/^\s*export\s*\{([^}]*)\}\s*;?\s*$/gm, (m, inner) => {
    inner
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => {
        const parts = s.split(/\s+as\s+/);
        names.push(parts[1] ? `${parts[0].trim()}:${parts[1].trim()}` : parts[0]);
      });
    return '';
  });
  if (!names.length) return code;
  const assigns = names
    .map((n) => {
      if (n.includes(':')) {
        const [orig, alias] = n.split(':').map((x) => x.trim());
        return `try { window['${alias}'] = ${orig}; } catch (_) {}`;
      }
      return `try { window['${n}'] = ${n}; } catch (_) {}`;
    })
    .join('\n');
  return `${out}\n/* ESM→window shim (harness de testes) */\n${assigns}\n`;
}
