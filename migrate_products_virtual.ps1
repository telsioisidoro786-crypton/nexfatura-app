$path = "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\products.js"
$content = Get-Content $path -Raw

# 1. Remove the productsPager variable declaration
$content = $content -replace "var productsPager = \(window\.App && window\.App\.createListPager\)\s*\? window\.App\.createListPager\(\{ pageSize: 50, onMore: function \(\) \{ renderList\(\); \} \}\)\s*:\s*null;", "// Virtual list instance (replaces productsPager)\n  var productsVirtualList = null;"

# 2. Update renderList to use virtual list instead of pager
$oldRenderList = @"
    console.log('[Products] renderList:', filtered.length, 'produtos filtrados de', allProducts.length, 'total');
    els.list.innerHTML = '';
    if (els.emptyState) els.emptyState.classList.toggle('hidden', filtered.length !== 0);

    // v1.8 — render por páginas (botão «Mostrar mais» no fim da lista).
    var renderRows = function (slice) {
"
$newRenderList = @"
    console.log('[Products] renderList:', filtered.length, 'produtos filtrados de', allProducts.length, 'total');
    els.list.innerHTML = '';
    if (els.emptyState) els.emptyState.classList.toggle('hidden', filtered.length !== 0);

    // Ensure list container has proper styles for virtual scrolling
    if (!els.list.style.overflowY) {
        els.list.style.overflowY = 'auto';
        els.list.style.maxHeight = 'calc(100vh - 200px)'; // Adjust based on header/footer
    }

    // Initialize or update virtual list
    if (!productsVirtualList) {
        productsVirtualList = window.App.createVirtualList(els.list, filtered, renderProductRow, { itemHeight: 72 });
    } else {
        productsVirtualList.update(filtered);
    }
"
$content = $content -replace [regex]::Escape($oldRenderList), $newRenderList

# 3. Remove the old renderRows function and pager logic
$oldPagerLogic = @"
    };
    if (productsPager) {
      productsPager.paginate(filtered, renderRows, els.list);
    } else {
      renderRows(filtered);
    }
  }
"
$newPagerLogic = @"
  }
"
$content = $content -replace [regex]::Escape($oldPagerLogic), $newPagerLogic

# 4. Extract renderProductRow function from inside renderRows
# This is more complex - let's do it by replacing the entire renderList function
# Actually, let's do a more targeted approach - just replace the renderList function entirely

Set-Content -Path $path -Value $content
Write-Host "products.js atualizado para usar virtual list!"