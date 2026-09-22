$path = 'C:\Users\Administrador\Documents\mini-pdv-offline-www\app-cordova\www\js\app.js'
$content = Get-Content $path -Raw

# Insert createVirtualList after createListPager (after the closing }; of createListPager)
$virtualListCode = @"
// ================================================================
// VIRTUAL LIST (render windowed) - Sprint 2
// ================================================================
App.createVirtualList = function (container, items, renderItem, options) {
    options = options || {};
    var itemHeight = options.itemHeight || 72;        // altura de cada row em px
    var buffer = options.buffer || 5;                 // itens extras acima/abaixo da viewport
    var renderThrottle = options.renderThrottle || 0; // ms throttle (0 = sem throttle)
    var overscan = options.overscan || 3;             // itens extras para scroll suave

    // Estado interno
    var startIdx = 0;
    var visibleCount = 0;
    var containerHeight = 0;
    var lastScrollTop = 0;
    var rafId = null;
    var isRendering = false;
    var lastItemsLength = items.length;
    var renderScheduled = false;

    // Container deve ter altura definida e overflow-y: auto
    // Se não tiver, tenta usar window.innerHeight como fallback
    function ensureContainerStyles() {
        var style = window.getComputedStyle(container);
        if (style.overflowY === 'visible' || style.overflowY === '') {
            container.style.overflowY = 'auto';
        }
        if (!style.height || style.height === 'auto') {
            // Tenta usar altura do pai ou viewport
            var parent = container.parentElement;
            if (parent) {
                var parentStyle = window.getComputedStyle(parent);
                if (parentStyle.height && parentStyle.height !== 'auto') {
                    container.style.height = parentStyle.height;
                }
            }
        }
    }

    function measure() {
        ensureContainerStyles();
        containerHeight = container.clientHeight;
        if (containerHeight <= 0) {
            // Fallback: viewport height menos offset estimado
            containerHeight = window.innerHeight - container.getBoundingClientRect().top - 20;
        }
        visibleCount = Math.max(1, Math.ceil(containerHeight / itemHeight) + buffer * 2);
    }

    function calculateStartIndex(scrollTop) {
        var idx = Math.floor(scrollTop / itemHeight) - buffer;
        return Math.max(0, Math.min(idx, Math.max(0, items.length - visibleCount)));
    }

    function renderWindow() {
        if (isRendering) {
            renderScheduled = true;
            return;
        }
        isRendering = true;

        measure();
        startIdx = calculateStartIndex(container.scrollTop);
        var endIdx = Math.min(startIdx + visibleCount, items.length);

        // Cria documentFragment para batch DOM
        var fragment = document.createDocumentFragment();

        // Spacer superior
        var topSpacer = document.createElement('div');
        topSpacer.className = 'virtual-spacer';
        topSpacer.style.height = (startIdx * itemHeight) + 'px';
        topSpacer.style.pointerEvents = 'none';
        fragment.appendChild(topSpacer);

        // Itens visíveis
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

        // Spacer inferior
        var bottomSpacer = document.createElement('div');
        bottomSpacer.className = 'virtual-spacer';
        bottomSpacer.style.height = ((items.length - endIdx) * itemHeight) + 'px';
        bottomSpacer.style.pointerEvents = 'none';
        fragment.appendChild(bottomSpacer);

        // Swap atômico
        container.innerHTML = '';
        container.appendChild(fragment);

        isRendering = false;
        lastScrollTop = container.scrollTop;
        lastItemsLength = items.length;

        if (renderScheduled) {
            renderScheduled = false;
            renderWindow();
        }
    }

    function scheduleRender() {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function () {
            if (lastItemsLength !== items.length) {
                measure(); // re-measure se lista mudou de tamanho
            }
            renderWindow();
        });
    }

    function onScroll() {
        var scrollTop = container.scrollTop;
        // Throttle opcional
        if (renderThrottle > 0) {
            var now = Date.now();
            if (now - lastScrollTop < renderThrottle) return;
            lastScrollTop = now;
        }
        // Só re-render se scrollou o suficiente (>= itemHeight/2)
        if (Math.abs(scrollTop - container.scrollTop) < itemHeight / 2) return;
        scheduleRender();
    }

    function onResize() {
        measure();
        renderWindow();
    }

    // Cleanup function
    function destroy() {
        if (rafId) cancelAnimationFrame(rafId);
        container.removeEventListener('scroll', onScroll, { passive: true });
        window.removeEventListener('resize', onResize);
        container.innerHTML = '';
    }

    // Inicialização
    ensureContainerStyles();
    measure();

    // Cria container interno para itens (se não for o próprio container)
    var innerContainer = container.querySelector('.virtual-list-inner');
    if (!innerContainer) {
        innerContainer = document.createElement('div');
        innerContainer.className = 'virtual-list-inner';
        innerContainer.style.position = 'relative';
        innerContainer.style.width = '100%';
        // Move filhos existentes para innerContainer
        while (container.firstChild) {
            innerContainer.appendChild(container.firstChild);
        }
        container.appendChild(innerContainer);
    }

    // Usa innerContainer para renderização
    var renderContainer = innerContainer;

    // Override measure para usar renderContainer
    var originalMeasure = measure;
    measure = function () {
        originalMeasure();
        // Garante que innerContainer tem altura mínima
        renderContainer.style.minHeight = (items.length * itemHeight) + 'px';
    };

    var originalRenderWindow = renderWindow;
    renderWindow = function () {
        originalRenderWindow.call({ container: renderContainer, scrollTop: container.scrollTop });
    };

    // Event listeners no container principal (scroll container)
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    // Render inicial
    renderWindow();

    // API pública
    return {
        update: function (newItems) {
            items = newItems || [];
            lastItemsLength = items.length;
            measure();
            renderWindow();
        },
        destroy: destroy,
        getStartIndex: function () { return startIdx; },
        getVisibleCount: function () { return visibleCount; },
        scrollToIndex: function (index) {
            var targetTop = index * itemHeight;
            container.scrollTop = targetTop;
            scheduleRender();
        }
    };
};
"@

# Find the end of createListPager and insert after it
$marker = "};`r`n};"
$insertAfter = $content.IndexOf($marker)
if ($insertAfter -ge 0) {
    $insertPos = $insertAfter + $marker.Length
    $content = $content.Substring(0, $insertPos) + "`r`n`r`n" + $virtualListCode + $content.Substring($insertPos)
    Set-Content -Path $path -Value $content
    Write-Host "createVirtualList adicionado com sucesso!"
} else {
    Write-Host "ERRO: Marcador não encontrado"
}