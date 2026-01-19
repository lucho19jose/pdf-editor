// Debug overlay for click troubleshooting
(function() {
  console.log('🐛 Loading click debugger...');

  let debugMode = false;
  let overlay = null;

  function createDebugOverlay() {
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'click-debug-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 10px;
      right: 10px;
      background: rgba(0, 0, 0, 0.9);
      color: #00ff00;
      padding: 15px;
      border-radius: 8px;
      font-family: monospace;
      font-size: 12px;
      z-index: 10000;
      max-width: 400px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
    `;
    overlay.innerHTML = `
      <div style="margin-bottom: 10px; font-weight: bold; color: #ffff00;">
        🐛 Click Debug Mode
      </div>
      <div id="debug-info">
        Click anywhere on the PDF to debug...
      </div>
      <div style="margin-top: 10px; font-size: 10px; color: #888;">
        Press Ctrl+D to toggle debug mode
      </div>
    `;
    document.body.appendChild(overlay);
    return overlay;
  }

  function updateDebugInfo(info) {
    const debugInfo = document.getElementById('debug-info');
    if (debugInfo) {
      debugInfo.innerHTML = info;
    }
  }

  function highlightClickableAreas() {
    const textItems = document.querySelectorAll('.text-item');
    textItems.forEach(item => {
      const rect = item.getBoundingClientRect();
      const highlight = document.createElement('div');
      highlight.className = 'click-debug-highlight';
      highlight.style.cssText = `
        position: absolute;
        left: ${rect.left + window.scrollX}px;
        top: ${rect.top + window.scrollY}px;
        width: ${rect.width}px;
        height: ${rect.height}px;
        border: 2px dashed #00ff00;
        background: rgba(0, 255, 0, 0.1);
        pointer-events: none;
        z-index: 9999;
      `;
      document.body.appendChild(highlight);
    });
    console.log(`✓ Highlighted ${textItems.length} clickable text areas`);
  }

  function clearHighlights() {
    const highlights = document.querySelectorAll('.click-debug-highlight');
    highlights.forEach(h => h.remove());
  }

  function toggleDebugMode() {
    debugMode = !debugMode;

    if (debugMode) {
      createDebugOverlay();
      highlightClickableAreas();

      // Add global click listener
      document.addEventListener('click', globalClickHandler, true);
      console.log('🐛 Debug mode ON - Click anywhere to see debug info');
    } else {
      if (overlay) overlay.remove();
      clearHighlights();
      document.removeEventListener('click', globalClickHandler, true);
      console.log('🐛 Debug mode OFF');
    }
  }

  function globalClickHandler(e) {
    const target = e.target;
    const computedStyle = window.getComputedStyle(target);

    let info = `
      <strong>Last Click:</strong><br>
      Element: ${target.tagName}.${target.className}<br>
      Text: "${target.textContent?.substring(0, 30)}..."<br>
      <br>
      <strong>Styles:</strong><br>
      pointer-events: ${computedStyle.pointerEvents}<br>
      z-index: ${computedStyle.zIndex}<br>
      position: ${computedStyle.position}<br>
      <br>
      <strong>Is .text-item?</strong> ${target.classList.contains('text-item') ? '✅ YES' : '❌ NO'}<br>
      <strong>contentEditable:</strong> ${target.contentEditable}<br>
      <br>
      <strong>Element at point:</strong><br>
    `;

    // Check what's actually at the click coordinates
    const elementsAtPoint = document.elementsFromPoint(e.clientX, e.clientY);
    elementsAtPoint.slice(0, 5).forEach((el, i) => {
      info += `  ${i+1}. ${el.tagName}.${el.className}<br>`;
    });

    updateDebugInfo(info);
  }

  // Toggle with Ctrl+D
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'd') {
      e.preventDefault();
      toggleDebugMode();
    }
  });

  // Auto-enable debug mode on load for troubleshooting
  setTimeout(() => {
    console.log('🐛 Press Ctrl+D to toggle debug mode');
    console.log('🐛 Debug mode will show:');
    console.log('   - Green dashed boxes around clickable text');
    console.log('   - Click info overlay in top-right');
    console.log('   - What element is actually receiving clicks');
  }, 1000);

  console.log('✓ Click debugger loaded');
})();
