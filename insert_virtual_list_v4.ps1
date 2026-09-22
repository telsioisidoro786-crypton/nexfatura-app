$path = "C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js"
$content = Get-Content $path -Raw

$virtualListCode = @"
// ================================================================
// VIRTUAL LIST (render windowed) - Sprint 2
// ================================================================
App.createVirtualList = function (container, items, renderItem, options) {
    options = options || {};
    var itemHeight = options.itemHeight || 72;
    var buffer = options.buffer || 5;
    var renderThrottle = options.renderThrottle || 0;

    var startIdx = 0;
    var visibleCount = 0;
    var containerHeight = 0;
    var isRendering = false;
    var lastItemsLength = items.length;

    function ensureContainerStyles() {
        var style = window.getComputedStyle(container);
        if (style.overflowY === 'visible' || style.overflowY === '') {
            container.style.overflowY = 'auto';
        }
    }

    function measure() {
        ensureContainerStyles();
        containerHeight = container.clientHeight;
        if (containerHeight <= 0) {
            containerHeight = window.innerHeight - container.getBoundingClientRect().top - 20;
        }
        visibleCount = Math.max(1, Math.ceil(containerHeight / itemHeight) + buffer * 2);
    }

    function calculateStartIndex(scrollTop) {
        var idx = Math.floor(scrollTop / itemHeight) - buffer;
        return Math.max(0, Math.min(idx, Math.max(0, items.length - visibleCount)));
    }

    function renderWindow() {
        if (isRendering) return;
        isRendering = true;

        measure();
        startIdx = calculateStartIndex(container.scrollTop);
        var endIdx = Math.min(startIdx + visibleCount, items.length);

        var fragment = document.createDocumentFragment();

        var topSpacer = document.createElement('div');
        topSpacer.className = 'virtual-spacer';
        topSpacer.style.height = (startIdx * itemHeight) + 'px';
        topSpacer.style.pointerEvents = 'none';
        fragment.appendChild(topSpacer);

        for (var i = startIdx; i < endIdx; i++) {
            var item = items[i];
            var div = document.createElement('div');
            div.className = 'virtual-item';
            div.style.position = 'absolute';
            div.style.top = (i * itemHeight) + 'px';
            div.style.height = itemHeight + 'px';
            div.style.width = '100%';
            div.style.boxSizing = 'border-box';
            div.innerHTML = renderItem(item);
            div.dataset.virtualIndex = i;
            fragment.appendChild(div);
        }

        var bottomSpacer = document.createElement('div');
        bottomSpacer.className = 'virtual-spacer';
        bottomSpacer.style.height = ((items.length - endIdx) * itemHeight) + 'px';
        bottomSpacer.style.pointerEvents = 'none';
        fragment.appendChild(bottomSpacer);

        container.innerHTML = '';
        container.appendChild(fragment);

        isRendering = false;
    }

    function scheduleRender() {
        if (window.virtualListRafId) cancelAnimationFrame(window.virtualListRafId);
        window.virtualListRafId = requestAnimationFrame(function () {
            renderWindow();
        });
    }

    function onScroll() {
        if (window.virtualListThrottle) return;
        window.virtualListThrottle = true;
        setTimeout(function () { window.virtualListThrottle = false; }, 16);
        scheduleRender();
    }

    function onResize() {
        renderWindow();
    }

    function destroy() {
        if (window.virtualListRafId) cancelAnimationFrame(window.virtualListRafId);
        container.removeEventListener('scroll', onScroll, { passive: true });
        window.removeEventListener('resize', onResize);
        container.innerHTML = '';
    }

    measure();

    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    renderWindow();

    return {
        update: function (newItems) {
            items = newItems || [];
            renderWindow();
        },
        destroy: destroy,
        scrollToIndex: function (index) {
            container.scrollTop = index * (options.itemHeight || 72);
        }
    };
};
"@

$marker = "// ================================================================`r`n// TAB BAR"
$insertPos = $content.IndexOf($marker)
if ($insertPos -ge 0) {
    $content = $content.Substring(0, $insertPos) + "`r`n`r`n" + $virtualListCode + "`r`n`r`n" + $content.Substring($insertPos)
    Set-Content -Path $path -Value $content -Encoding UTF8
    Write-Host "createVirtualList inserido com sucesso na posicao $insertPos!"
} else {
    Write-Host "ERRO: Marcador TAB BAR não encontrado"
}