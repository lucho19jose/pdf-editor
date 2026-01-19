// Fix for inline text editing - ensure text layer is clickable
(function() {
  console.log('🔧 Applying click fix for inline editing...');

  // Wait for DOM to be ready
  function applyFix() {
    const textLayer = document.querySelector('.text-layer');
    const fabricCanvas = document.querySelector('#fabricCanvas');

    if (textLayer) {
      textLayer.style.zIndex = '600';
      textLayer.style.pointerEvents = 'none'; // Container is non-clickable
      console.log('✓ Text layer z-index set to 600');
    }

    if (fabricCanvas) {
      fabricCanvas.style.pointerEvents = 'none'; // Fabric doesn't block clicks
      fabricCanvas.style.zIndex = '500';
      console.log('✓ Fabric canvas pointer-events disabled');
    }

    // Make all text items clickable
    const textItems = document.querySelectorAll('.text-item');
    textItems.forEach(item => {
      item.style.pointerEvents = 'auto'; // Individual items ARE clickable
      item.style.zIndex = '601';
    });

    if (textItems.length > 0) {
      console.log(`✓ Made ${textItems.length} text items clickable`);
    }
  }

  // Apply immediately
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyFix);
  } else {
    applyFix();
  }

  // Also apply when PDF is loaded (text layer is created)
  const observer = new MutationObserver(() => {
    applyFix();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  console.log('✓ Click fix applied and monitoring for changes');
})();
