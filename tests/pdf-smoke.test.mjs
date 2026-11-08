/**
 * v1.6 — Smoke test do gerador PDF próprio (www/js/pdf.js, zero dependências).
 * Constrói um relatório com texto e tabela e valida que os bytes resultantes
 * são um PDF 1.4 estruturalmente válido (cabeçalho, catálogo, xref e EOF).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, loadModule } from './helpers/env.mjs';

// Node ≥ 18 tem Blob global — é tudo o que o build() precisa além de Uint8Array.
const sandbox = createSandbox({ Blob: globalThis.Blob });
loadModule(sandbox, 'pdf.js');
const Pdf = sandbox.window.Pdf;

async function bytesOf(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

describe('Pdf.create + build (gerador próprio)', () => {
  it('produz um Blob application/pdf com estrutura válida', async () => {
    const doc = Pdf.create({
      company: 'Mercado Kimbo',
      meta: 'Relatório de Testes\n2026-08-23',
      title: 'Vendas',
    });
    doc.note('Linha simples de texto');
    doc.table({
      cols: [
        { label: 'Produto', w: 3 },
        { label: 'Qtd', w: 1, align: 'right' },
        { label: 'Total', w: 2, align: 'right' },
      ],
      rows: [
        ['Arroz 5kg', '2', '9.000,00 Kz'],
        ['Óleo 1L', '1', '2.200,00 Kz'],
      ],
    });
    const blob = await doc.build();

    assert.ok(blob instanceof globalThis.Blob);
    assert.equal(blob.type, 'application/pdf');

    const bytes = await bytesOf(blob);
    const head = String.fromCharCode(...bytes.slice(0, 8));
    assert.equal(head, '%PDF-1.4');

    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.includes('/Catalog'), 'falta o catálogo');
    assert.ok(text.includes('/Root 1 0 R'), 'falta a raiz do documento');
    assert.match(text, /xref\n0 \d+/);
    assert.ok(text.trimEnd().endsWith('%%EOF'));
  });

  it('texto com parênteses e acentos não corrige mal o ficheiro', async () => {
    const doc = Pdf.create({ company: 'Loja (Filial) ãéí' });
    doc.note('Total (com IVA) — ação');
    const blob = await doc.build();
    const bytes = await bytesOf(blob);
    // Parênteses têm de estar escapados dentro das strings do content stream
    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.includes('\\('), 'parênteses deviam estar escapados');
    assert.equal(String.fromCharCode(...bytes.slice(0, 8)), '%PDF-1.4');
  });

  it('muitas linhas forçam múltiplas páginas sem erro', async () => {
    const doc = Pdf.create({ company: 'Stress' });
    const rows = [];
    for (let i = 1; i <= 120; i++) rows.push([`Produto ${i}`, String(i), String(i * 10)]);
    doc.table({
      cols: [
        { label: 'Nome', w: 3 },
        { label: 'N', w: 1 },
        { label: 'Soma', w: 1 },
      ],
      rows,
    });
    const blob = await doc.build();
    const text = Buffer.from(await bytesOf(blob)).toString('latin1');
    const pages = text.match(/\/Type \/Page[^s]/g) || [];
    assert.ok(pages.length >= 2, `esperadas 2+ páginas, saíram ${pages.length}`);
    assert.ok(text.trimEnd().endsWith('%%EOF'));
  });
});
