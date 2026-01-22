// ============================================
// PDF Engine - Professional PDF Editing System
// Architecture: Adobe/Sejda-like layer system
// ============================================

/**
 * PDF Engine Core
 * Manages three separate layers:
 * 1. Visualization Layer (PDF.js + Canvas) - Read-only rendering
 * 2. Annotation Layer (Fabric.js) - Live editing overlay
 * 3. PDF Modification Layer (pdf-lib) - Actual PDF data changes
 */

class PDFEngine {
  constructor() {
    this.pdfJsDoc = null;           // PDF.js document (visualization)
    this.pdfLibDoc = null;          // pdf-lib document (editing)
    this.pdfBytes = null;           // Original PDF bytes
    this.fabricCanvas = null;       // Fabric.js canvas (annotation layer)

    // State management
    this.currentPage = 1;
    this.totalPages = 0;
    this.scale = 1.5;
    this.pageRotations = new Map();

    // Layer management
    this.textObjects = new Map();       // Page -> Text objects
    this.annotations = new Map();       // Page -> Annotations
    this.modifications = new Map();     // Page -> Pending modifications
    this.textBlocks = new Map();        // Page -> Text blocks (paragraphs)
    this.blockIndexMap = new Map();     // Page -> Map(itemIndex -> block)

    // Undo/Redo
    this.history = [];
    this.historyIndex = -1;

    // Canvas references
    this.pdfCanvas = null;
    this.textLayer = null;

    // Worker for heavy operations (WebAssembly-powered via PDF.js)
    this.workerManager = new WorkerManager();
    this.workerManager.initialize();

    // Callbacks
    this.onStateChange = null;
    this.onError = null;
    this.onProgress = null;
  }

  // ============================================
  // Initialization
  // ============================================

  async initialize(pdfCanvasElement, fabricCanvasElement, textLayerElement) {
    this.pdfCanvas = pdfCanvasElement;
    this.textLayer = textLayerElement;

    // Initialize Fabric.js canvas for annotations
    this.fabricCanvas = new fabric.Canvas(fabricCanvasElement, {
      selection: true,
      preserveObjectStacking: true,
      enableRetinaScaling: true,
      renderOnAddRemove: true,
      stateful: true
    });

    // Setup Fabric.js event handlers
    this.setupFabricEvents();

    console.log('PDF Engine initialized');
  }

  // ============================================
  // Document Loading
  // ============================================

  async loadDocument(pdfBytes) {
    try {
      this.pdfBytes = new Uint8Array(pdfBytes);

      // Load with PDF.js for visualization
      const loadingTask = pdfjsLib.getDocument({ data: this.pdfBytes.slice() });
      this.pdfJsDoc = await loadingTask.promise;
      this.totalPages = this.pdfJsDoc.numPages;

      // Load with pdf-lib for editing
      this.pdfLibDoc = await PDFLib.PDFDocument.load(this.pdfBytes.slice());

      // Initialize page maps
      for (let i = 1; i <= this.totalPages; i++) {
        this.textObjects.set(i, []);
        this.annotations.set(i, []);
        this.modifications.set(i, []);
        this.textBlocks.set(i, []);
        this.blockIndexMap.set(i, new Map());
      }

      this.currentPage = 1;
      this.emitStateChange('document-loaded');

      return {
        success: true,
        totalPages: this.totalPages
      };
    } catch (error) {
      console.error('Error loading document:', error);
      this.emitError('Failed to load PDF document', error);
      return { success: false, error: error.message };
    }
  }

  // ============================================
  // Page Rendering
  // ============================================

  async renderPage(pageNumber) {
    if (!this.pdfJsDoc || pageNumber < 1 || pageNumber > this.totalPages) {
      return;
    }

    try {
      this.currentPage = pageNumber;
      const page = await this.pdfJsDoc.getPage(pageNumber);

      // Get rotation for this page
      const rotation = this.pageRotations.get(pageNumber) || 0;
      const viewport = page.getViewport({ scale: this.scale, rotation });

      // Sync text layer scale for PDF.js text rendering
      if (this.textLayer) {
        this.textLayer.style.setProperty('--scale-factor', viewport.scale);
        if (pdfjsLib.setLayerDimensions) {
          pdfjsLib.setLayerDimensions(this.textLayer, viewport, false, true);
        } else {
          this.textLayer.style.width = viewport.width + 'px';
          this.textLayer.style.height = viewport.height + 'px';
        }
      }

      // Setup PDF canvas
      const context = this.pdfCanvas.getContext('2d');
      this.pdfCanvas.width = viewport.width;
      this.pdfCanvas.height = viewport.height;

      // Render PDF to canvas (Layer 1: Visualization)
      await page.render({
        canvasContext: context,
        viewport: viewport
      }).promise;

      // Extract and render text layer (for selection)
      await this.renderTextLayer(page, viewport);

      // Setup Fabric canvas to match PDF canvas size
      this.fabricCanvas.setDimensions({
        width: viewport.width,
        height: viewport.height
      });

      // Restore annotations for this page (Layer 2: Annotations)
      this.restoreAnnotationsForPage(pageNumber);

      this.emitStateChange('page-rendered', { pageNumber, viewport });

      return { success: true, viewport };
    } catch (error) {
      console.error('Error rendering page:', error);
      this.emitError('Failed to render page', error);
      return { success: false, error: error.message };
    }
  }

  async renderTextLayer(page, viewport) {
    // Clear existing text layer
    this.textLayer.innerHTML = '';

    try {
      const textContent = await page.getTextContent();
      const textItems = [];

      if (pdfjsLib.renderTextLayer) {
        const textDivs = [];
        const renderTask = pdfjsLib.renderTextLayer({
          textContent,
          container: this.textLayer,
          viewport,
          textDivs,
          enhanceTextSelection: true
        });

        if (renderTask && renderTask.promise) {
          await renderTask.promise;
        }

        textDivs.forEach((div, index) => {
          const item = textContent.items[index];
          if (!item || !item.str || item.str.trim() === '') return;

          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);
          const angle = Math.atan2(tx[1], tx[0]);

          div.classList.add('text-item');
          div.style.cursor = 'text';
          div.style.userSelect = 'text';

          // Store metadata for editing
          // Note: tx[4] and tx[5] are already in screen coordinates after viewport transform
          // tx[4] = X from left, tx[5] = Y from top (viewport transform handles the flip)
          div.dataset.text = item.str;
          div.dataset.itemIndex = index;
          div.dataset.x = tx[4];
          div.dataset.y = tx[5];  // Already in screen coords - Y from top
          div.dataset.fontSize = fontSize;
          div.dataset.scale = viewport.scale;
          div.dataset.isReversed = item.transform && item.transform[0] < 0 ? '1' : '0';
          div.dataset.textWidth = item.width || 0;
          div.dataset.angle = angle;

          div.addEventListener('click', (e) => {
            if (window.app?.currentTool === 'edit') {
              e.stopPropagation();
              this.enableInlineTextEdit(div, item, viewport);
            }
          });

          textItems.push({
            element: div,
            text: item.str,
            index: index,
            x: tx[4],
            y: tx[5],  // Already in screen coords - Y from top
            fontSize: fontSize,
            angle: angle,
            transform: item.transform,
            width: item.width,
            height: item.height,
            originalItem: item
          });
        });
      } else {
        textContent.items.forEach((item, index) => {
          if (!item.str || item.str.trim() === '') return;

          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);
          const angle = Math.atan2(tx[1], tx[0]);
          const angleDeg = angle * (180 / Math.PI);

          const div = document.createElement('div');
          div.className = 'text-item';
          div.textContent = item.str;
          div.style.left = tx[4] + 'px';
          div.style.top = tx[5] + 'px';  // Already in screen coords
          div.style.fontSize = fontSize + 'px';
          if (angleDeg !== 0) {
            div.style.transform = `rotate(${-angleDeg}deg)`;
            div.style.transformOrigin = '0 100%';
          }
          div.style.cursor = 'text';
          div.style.userSelect = 'text';
          div.style.lineHeight = '1';

          div.dataset.text = item.str;
          div.dataset.itemIndex = index;
          div.dataset.x = tx[4];
          div.dataset.y = tx[5];  // Already in screen coords
          div.dataset.fontSize = fontSize;
          div.dataset.scale = viewport.scale;
          div.dataset.isReversed = item.transform && item.transform[0] < 0 ? '1' : '0';
          div.dataset.textWidth = item.width || 0;
          div.dataset.angle = angle;

          div.addEventListener('click', (e) => {
            if (window.app?.currentTool === 'edit') {
              e.stopPropagation();
              this.enableInlineTextEdit(div, item, viewport);
            }
          });

          this.textLayer.appendChild(div);

          textItems.push({
            element: div,
            text: item.str,
            index: index,
            x: tx[4],
            y: tx[5],  // Already in screen coords - Y from top
            fontSize: fontSize,
            angle: angle,
            transform: item.transform,
            width: item.width,
            height: item.height,
            originalItem: item
          });
        });
      }

      this.textObjects.set(this.currentPage, textItems);
      const blockResult = this.buildTextBlocks(textItems);
      this.textBlocks.set(this.currentPage, blockResult.blocks);
      this.blockIndexMap.set(this.currentPage, blockResult.itemIndexMap);
      this.applyTextReplacementsToLayer(this.currentPage);
    } catch (error) {
      console.error('Error rendering text layer:', error);
    }
  }

  applyTextReplacementsToLayer(pageNumber) {
    const replacements = this.modifications.get(pageNumber) || [];
    if (replacements.length === 0) return;

    const textItems = this.textObjects.get(pageNumber) || [];
    const tolerance = 2;

    textItems.forEach(item => {
      const match = replacements.find(rep => {
        if (Array.isArray(rep.itemIndices) && rep.itemIndices.includes(item.index)) {
          return true;
        }
        if (Number.isFinite(rep.itemIndex) && Number.isFinite(item.index)) {
          return rep.itemIndex === item.index;
        }
        const sameText = rep.oldText === item.text;
        const closeX = Math.abs(rep.x - item.x) <= tolerance;
        const closeY = Math.abs(rep.y - item.y) <= tolerance;
        return sameText && closeX && closeY;
      });

      if (match && item.element) {
        // Hide the original text element completely - the replacement text
        // is rendered by Fabric.js on the annotation layer
        item.element.textContent = ''; // Clear the text content
        item.element.style.cssText = 'visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; display: none !important;';
        item.element.classList.add('replaced');
      }
    });
  }

  buildTextBlocks(textItems) {
    const items = (textItems || []).filter(item => item && item.text && item.text.trim() !== '');
    if (items.length === 0) {
      return { blocks: [], itemIndexMap: new Map() };
    }

    const lines = [];

    items.forEach(item => {
      const tolerance = Math.max(2, (item.fontSize || 10) * 0.5);
      let line = lines.find(l => Math.abs(item.y - l.y) <= l.tolerance);

      if (!line) {
        line = {
          y: item.y,
          tolerance,
          items: [],
          maxFontSize: item.fontSize || 10,
          minX: item.x,
          maxX: item.x + (item.width || 0)
        };
        lines.push(line);
      }

      line.items.push(item);
      line.maxFontSize = Math.max(line.maxFontSize, item.fontSize || 10);
      line.minX = Math.min(line.minX, item.x);
      line.maxX = Math.max(line.maxX, item.x + (item.width || 0));
    });

    lines.forEach(line => {
      line.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prev = null;
      line.items.forEach(it => {
        const token = it.text || '';
        if (prev) {
          const gap = it.x - (prev.x + (prev.width || 0));
          if (gap > (line.maxFontSize * 0.2)) {
            text += ' ';
          }
        }
        text += token;
        prev = it;
      });
      line.text = text;
      line.height = line.maxFontSize * 1.2;
    });

    lines.sort((a, b) => (a.y - b.y) || (a.minX - b.minX));

    const blocks = [];
    const itemIndexMap = new Map();
    let current = null;

    lines.forEach(line => {
      if (!current) {
        current = {
          id: `block-${this.currentPage}-${blocks.length + 1}`,
          lines: [line],
          x: line.minX,
          y: line.y,
          maxX: line.maxX,
          maxY: line.y + line.height,
          fontSizeSum: line.maxFontSize,
          lineCount: 1
        };
        return;
      }

      const gap = line.y - current.maxY;
      const avgLineHeight = (current.fontSizeSum / current.lineCount) * 1.2;
      const sameParagraph = gap <= avgLineHeight * 1.5;

      if (!sameParagraph) {
        blocks.push(current);
        current = {
          id: `block-${this.currentPage}-${blocks.length + 1}`,
          lines: [line],
          x: line.minX,
          y: line.y,
          maxX: line.maxX,
          maxY: line.y + line.height,
          fontSizeSum: line.maxFontSize,
          lineCount: 1
        };
        return;
      }

      current.lines.push(line);
      current.x = Math.min(current.x, line.minX);
      current.maxX = Math.max(current.maxX, line.maxX);
      current.maxY = Math.max(current.maxY, line.y + line.height);
      current.fontSizeSum += line.maxFontSize;
      current.lineCount += 1;
    });

    if (current) {
      blocks.push(current);
    }

    const finalizedBlocks = blocks.map(block => {
      const blockText = block.lines.map(l => l.text).join('\n').trim();
      const itemIndices = [];
      const itemsInBlock = [];

      block.lines.forEach(l => {
        l.items.forEach(it => {
          if (!itemIndices.includes(it.index)) {
            itemIndices.push(it.index);
          }
          itemsInBlock.push(it);
        });
      });

      const fontSize = block.lineCount > 0 ? (block.fontSizeSum / block.lineCount) : 12;
      const result = {
        id: block.id,
        x: block.x,
        y: block.y,
        width: Math.max(20, block.maxX - block.x),
        height: Math.max(12, block.maxY - block.y),
        text: blockText,
        fontSize,
        itemIndices,
        items: itemsInBlock
      };

      itemIndices.forEach(index => itemIndexMap.set(index, result));
      return result;
    });

    return { blocks: finalizedBlocks, itemIndexMap };
  }

  getBlockForItemIndex(pageNumber, itemIndex) {
    const map = this.blockIndexMap.get(pageNumber);
    if (!map) return null;
    return map.get(itemIndex) || null;
  }

  // ============================================
  // Inline Text Editing (Adobe/Sejda-style)
  // ============================================

  enableInlineTextEdit(divElement, originalItem, viewport) {
    console.log('✏️ ENABLING EDIT MODE FOR:', divElement.textContent);

    // Skip if already editing
    if (divElement.contentEditable === 'true') {
      console.log('   Already editing, skipping');
      return;
    }

    // Store original text
    const originalText = divElement.textContent;
    const originalStyle = divElement.getAttribute('style') || '';
    const originalClass = divElement.className;

    console.log('   Making element editable...');

    // Get position data for the white cover
    const divRect = divElement.getBoundingClientRect();
    const containerRect = this.textLayer.parentElement.getBoundingClientRect();
    const coverPadding = 1;
    const dataX = parseFloat(divElement.dataset.x);
    const dataY = parseFloat(divElement.dataset.y);
    const x = Number.isFinite(dataX) ? dataX : (divRect.left - containerRect.left);
    const y = Number.isFinite(dataY) ? dataY : (divRect.top - containerRect.top);
    const width = divRect.width;
    const height = divRect.height;

    // CRITICAL FIX: Create a DOM-based white cover div to hide the original PDF canvas text
    // This must be a DOM element (not Fabric.js) because:
    // - Fabric canvas has z-index: 500
    // - Text layer has z-index: 600
    // - We need the cover to be ABOVE the PDF canvas (z-index 0) to hide original text
    // - But BELOW the text layer (z-index 600) so it doesn't interfere with editing
    // Solution: Insert the cover div into the pdf-container with z-index 550
    const editingCoverDiv = document.createElement('div');
    editingCoverDiv.className = 'editing-cover-div';
    editingCoverDiv.dataset.itemIndex = divElement.dataset.itemIndex;
    editingCoverDiv.style.cssText = `
      position: absolute;
      left: ${x - 2}px;
      top: ${y - 2}px;
      width: ${width + 4}px;
      height: ${height + 4}px;
      background: white;
      z-index: 400;
      pointer-events: none;
    `;

    // Insert into the pdf-container (parent of text layer)
    const pdfContainer = this.textLayer.parentElement;
    pdfContainer.appendChild(editingCoverDiv);
    console.log('   Added DOM white cover to hide PDF canvas text at z-index 400');

    // Make div editable
    divElement.contentEditable = 'true';
    divElement.classList.add('editing');
    divElement.setAttribute('spellcheck', 'false');
    divElement.focus();

    // Select all text
    const range = document.createRange();
    range.selectNodeContents(divElement);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    let hasUserInput = false;
    let hasFinished = false;

    const inputHandler = () => {
      hasUserInput = true;
    };

    divElement.addEventListener('input', inputHandler);

    // Helper function to remove the editing cover
    const removeEditingCover = () => {
      if (editingCoverDiv && editingCoverDiv.parentElement) {
        editingCoverDiv.parentElement.removeChild(editingCoverDiv);
        console.log('   Removed DOM editing cover');
      }
    };

    // Handle when done editing
    const finishEditing = (wasCancelled = false) => {
      if (hasFinished) {
        return;
      }
      hasFinished = true;

      const newText = divElement.textContent.trim();

      divElement.contentEditable = 'false';
      divElement.classList.remove('editing');
      divElement.removeEventListener('input', inputHandler);

      const selection = window.getSelection();
      if (selection) selection.removeAllRanges();

      if (!wasCancelled && newText !== '' && (hasUserInput || newText !== originalText)) {
        // Text was changed - replace with Fabric overlay
        // Keep the cover div - it will be removed when we add the permanent Fabric cover
        // Pass the cover div to replaceTextInPDF so it can handle the transition
        this.replaceTextInPDF(divElement, originalText, newText, viewport, editingCoverDiv);
        divElement.dataset.text = newText;
      } else {
        // Cancelled or unchanged - restore original and remove the cover
        removeEditingCover();
        divElement.textContent = originalText;
        divElement.className = originalClass;
        if (originalStyle) {
          divElement.setAttribute('style', originalStyle);
        } else {
          divElement.removeAttribute('style');
        }
      }
    };

    // Handle blur (click away)
    const blurHandler = () => {
      if (hasFinished) return;
      finishEditing(false);
      divElement.removeEventListener('blur', blurHandler);
      divElement.removeEventListener('keydown', keyHandler);
    };

    // Handle Enter key
    const keyHandler = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEditing(false);
        divElement.removeEventListener('blur', blurHandler);
        divElement.removeEventListener('keydown', keyHandler);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishEditing(true); // Mark as cancelled
        divElement.removeEventListener('blur', blurHandler);
        divElement.removeEventListener('keydown', keyHandler);
      }
    };

    divElement.addEventListener('blur', blurHandler);
    divElement.addEventListener('keydown', keyHandler);
  }

  enableInlineBlockEdit(block, viewport) {
    console.warn('Block edit disabled; use inline editing instead.');
    return;
    if (!block || !block.items || block.items.length === 0) return;

    if (this.activeBlockEditor && this.activeBlockEditor.blockId === block.id) {
      return;
    }

    if (this.activeBlockEditor) {
      this.activeBlockEditor.cleanup();
      this.activeBlockEditor = null;
    }

    const pdfContainer = this.textLayer.parentElement;
    const editor = document.createElement('div');
    editor.className = 'text-block-editor';
    editor.contentEditable = 'true';
    editor.setAttribute('spellcheck', 'false');
    editor.style.left = `${block.x}px`;
    editor.style.top = `${block.y}px`;
    editor.style.width = `${Math.max(block.width + 20, 120)}px`;
    editor.style.height = `${Math.max(block.height + 8, 24)}px`;
    editor.style.fontSize = `${Math.max(block.fontSize, 10)}px`;
    editor.style.lineHeight = '1.2';
    editor.style.fontFamily = 'Helvetica, Arial, sans-serif';
    editor.textContent = block.text || '';

    const editingCoverDiv = document.createElement('div');
    editingCoverDiv.className = 'editing-cover-div';
    editingCoverDiv.style.cssText = `
      position: absolute;
      left: ${block.x - 2}px;
      top: ${block.y - 2}px;
      width: ${block.width + 4}px;
      height: ${block.height + 4}px;
      background: white;
      z-index: 550;
      pointer-events: none;
    `;

    const originalStates = block.items.map(item => ({
      element: item.element,
      text: item.element ? item.element.textContent : '',
      className: item.element ? item.element.className : '',
      style: item.element ? item.element.getAttribute('style') || '' : ''
    }));

    const hideOriginals = () => {
      block.items.forEach(item => {
        if (!item.element) return;
        item.element.textContent = '';
        item.element.style.cssText = 'visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; display: none !important;';
        item.element.classList.add('replaced');
      });
    };

    const restoreOriginals = () => {
      originalStates.forEach(state => {
        if (!state.element) return;
        state.element.textContent = state.text;
        state.element.className = state.className;
        if (state.style) {
          state.element.setAttribute('style', state.style);
        } else {
          state.element.removeAttribute('style');
        }
      });
    };

    const removeEditingCover = () => {
      if (editingCoverDiv.parentElement) {
        editingCoverDiv.parentElement.removeChild(editingCoverDiv);
      }
    };

    let hasFinished = false;

    const finishEditing = (wasCancelled = false) => {
      if (hasFinished) return;
      hasFinished = true;

      const rawText = editor.innerText || '';
      const newText = rawText.replace(/\r\n/g, '\n').trimEnd();

      editor.contentEditable = 'false';

      if (!wasCancelled && newText !== '' && newText !== block.text) {
        const pageMods = this.modifications.get(this.currentPage) || [];
        pageMods.push({
          x: block.x,
          y: block.y,
          width: block.width,
          height: block.height,
          oldText: block.text,
          newText,
          itemIndices: [...block.itemIndices]
        });
        this.modifications.set(this.currentPage, pageMods);

        hideOriginals();

        const coverRect = new fabric.Rect({
          left: block.x - 2,
          top: block.y - 2,
          width: block.width + 4,
          height: block.height + 4,
          fill: 'white',
          stroke: 'white',
          strokeWidth: 0,
          selectable: false,
          evented: false
        });
        coverRect.customType = 'text-cover';
        coverRect.itemIndices = [...block.itemIndices];
        this.fabricCanvas.add(coverRect);
        if (this.fabricCanvas.sendObjectToBack) {
          this.fabricCanvas.sendObjectToBack(coverRect);
        } else {
          this.fabricCanvas.moveTo(coverRect, 0);
        }

        const textbox = new fabric.Textbox(newText, {
          left: block.x,
          top: block.y,
          fontSize: Math.max(block.fontSize, 10),
          fontFamily: 'Helvetica',
          fill: '#000000',
          width: Math.max(block.width + 50, 200),
          selectable: true,
          editable: true,
          hasControls: true
        });

        textbox.customType = 'replacement-text';
        textbox.originalText = block.text;
        textbox.itemIndices = [...block.itemIndices];

        this.fabricCanvas.add(textbox);
        this.fabricCanvas.renderAll();
        this.saveCurrentPageAnnotations();
        this.emitStateChange('text-replaced', { oldText: block.text, newText });
      } else {
        restoreOriginals();
      }

      removeEditingCover();
      if (editor.parentElement) {
        editor.parentElement.removeChild(editor);
      }
      this.activeBlockEditor = null;
    };

    const blurHandler = () => {
      finishEditing(false);
    };

    const keyHandler = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEditing(false);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finishEditing(true);
      }
    };

    editor.addEventListener('blur', blurHandler);
    editor.addEventListener('keydown', keyHandler);

    pdfContainer.appendChild(editingCoverDiv);
    pdfContainer.appendChild(editor);

    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);

    this.activeBlockEditor = {
      blockId: block.id,
      cleanup: () => {
        editor.removeEventListener('blur', blurHandler);
        editor.removeEventListener('keydown', keyHandler);
        removeEditingCover();
        if (editor.parentElement) editor.parentElement.removeChild(editor);
        restoreOriginals();
      }
    };
  }

  replaceTextInPDF(divElement, oldText, newText, viewport, editingCoverDiv = null) {
    const fontSize = parseFloat(divElement.dataset.fontSize) || 12;
    const angle = parseFloat(divElement.dataset.angle) || 0;

    // Get the bounding rect of the div element relative to the pdf container
    const divRect = divElement.getBoundingClientRect();
    const containerRect = this.textLayer.parentElement.getBoundingClientRect();

    const itemIndex = Number.parseInt(divElement.dataset.itemIndex, 10);
    const dataX = parseFloat(divElement.dataset.x);
    const dataY = parseFloat(divElement.dataset.y);
    const sourceScale = parseFloat(divElement.dataset.scale) || 1;
    const isReversed = divElement.dataset.isReversed === '1';
    const sourceTextWidth = parseFloat(divElement.dataset.textWidth) || 0;

    // Use dataset coordinates when available to avoid layout shift rounding
    const x = Number.isFinite(dataX) ? dataX : (divRect.left - containerRect.left);
    const y = Number.isFinite(dataY) ? dataY : (divRect.top - containerRect.top);
    const width = Math.max(1, divRect.width);
    const height = Math.max(1, divRect.height);
    const coverPadding = 1;

    console.log('📍 Text replacement position:', { x, y, width, height, fontSize });

    // Record replacement so it persists across re-renders (dedupe by itemIndex)
    const pageMods = this.modifications.get(this.currentPage) || [];
    const existingIndex = pageMods.findIndex(mod => mod.itemIndex === itemIndex);
    const replacement = {
      x,
      y,
      width,
      height,
      oldText,
      newText,
      itemIndex,
      sourceScale,
      isReversed,
      sourceTextWidth
    };
    if (existingIndex >= 0) {
      pageMods[existingIndex] = replacement;
    } else {
      pageMods.push(replacement);
    }
    this.modifications.set(this.currentPage, pageMods);

    // IMPORTANT: Completely hide and clear the original text element in the text layer
    // This must happen before adding Fabric objects since text layer is on top (z-index: 600)
    divElement.textContent = ''; // Clear the text content
    divElement.style.cssText = 'visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; display: none !important;';
    divElement.classList.add('replaced');

    // Check if there's an existing editing-cover from enableInlineTextEdit
    // If so, convert it to a permanent text-cover instead of creating a duplicate
    let coverRect = this.fabricCanvas.getObjects().find(obj => {
      if (obj.customType !== 'editing-cover') return false;
      if (obj.targetElement === divElement) return true;
      if (obj.targetItemIndex === itemIndex) return true;
      if (obj.itemIndex === itemIndex) return true;
      return false;
    });

    if (coverRect) {
      // Reuse the existing cover - just update its type and remove the element reference
      coverRect.set({
        left: x - coverPadding,
        top: y - coverPadding,
        width: width + coverPadding * 2,
        height: height + coverPadding * 2
      });
      coverRect.customType = 'text-cover';
      coverRect.itemIndex = itemIndex;
      delete coverRect.targetElement;
      delete coverRect.targetItemIndex;
      coverRect.setCoords();
      console.log('   Reusing existing editing cover as permanent text-cover');
    } else {
      // No existing cover found, create a new one (fallback)
      coverRect = new fabric.Rect({
        left: x - coverPadding,
        top: y - coverPadding,
        width: width + coverPadding * 2,
        height: height + coverPadding * 2,
        fill: 'white',
        stroke: 'white',
        strokeWidth: 0,
        selectable: false,
        evented: false
      });
      coverRect.customType = 'text-cover';
      coverRect.itemIndex = itemIndex;
      this.fabricCanvas.add(coverRect);
      // Send to back so it covers PDF canvas but not other annotations
      if (this.fabricCanvas.sendObjectToBack) {
        this.fabricCanvas.sendObjectToBack(coverRect);
      } else {
        this.fabricCanvas.moveTo(coverRect, 0);
      }
      console.log('   Created new text-cover (no existing editing cover found)');
    }

    // Add new text as Fabric textbox at the same position as the original text
    // FIX: Adjust for Fabric.js textbox padding/baseline to align with original text
    // Fabric textboxes have internal padding and baseline offset that shifts text
    const textbox = new fabric.Textbox(newText, {
      left: x,
      top: y, // Use exact position from dataset
      fontSize: fontSize,
      fontFamily: 'Helvetica',
      fill: '#000000',
      width: Math.max(width + 50, 200),
      lineHeight: 1,
      originX: 'left',
      originY: 'top',
      selectable: true,
      editable: true,
      hasControls: true,
      textAlign: 'left',
      splitByGrapheme: false
    });

    textbox.customType = 'replacement-text';
    textbox.originalText = oldText;
    textbox.itemIndex = itemIndex; // Store reference to original item
    textbox.sourceScale = sourceScale;
    textbox.isReversed = isReversed;
    textbox.sourceTextWidth = sourceTextWidth;

    const existingText = this.fabricCanvas.getObjects().find(obj =>
      obj.customType === 'replacement-text' && obj.itemIndex === itemIndex
    );
    if (existingText) {
      this.fabricCanvas.remove(existingText);
    }
    this.fabricCanvas.add(textbox);
    this.fabricCanvas.renderAll();

    // IMPORTANT: Keep the editing cover div as a permanent cover!
    // Don't remove it - it needs to stay to hide the original PDF canvas text
    if (editingCoverDiv && editingCoverDiv.parentElement) {
      // Convert from temporary editing cover to permanent cover
      editingCoverDiv.className = 'text-cover-div permanent';
      editingCoverDiv.dataset.permanent = 'true';
      console.log('   Converted editing cover to permanent cover (keeping it)');
    }

    // Persist annotations so replacement survives re-render
    this.saveCurrentPageAnnotations();

    this.emitStateChange('text-replaced', { oldText, newText });
  }

  // ============================================
  // Annotation Layer (Fabric.js)
  // ============================================

  setupFabricEvents() {
    // Object selection
    this.fabricCanvas.on('selection:created', (e) => {
      this.emitStateChange('object-selected', { objects: e.selected });
    });

    this.fabricCanvas.on('selection:updated', (e) => {
      this.emitStateChange('object-updated', { objects: e.selected });
    });

    this.fabricCanvas.on('selection:cleared', () => {
      this.emitStateChange('selection-cleared');
    });

    // Object modification
    this.fabricCanvas.on('object:modified', (e) => {
      this.addToHistory({
        type: 'modify',
        page: this.currentPage,
        object: e.target,
        before: e.target.__previousState,
        after: this.serializeObject(e.target)
      });
      this.emitStateChange('object-modified', { object: e.target });
    });

    // Object added
    this.fabricCanvas.on('object:added', (e) => {
      if (!e.target.__skipHistory) {
        this.addToHistory({
          type: 'add',
          page: this.currentPage,
          object: this.serializeObject(e.target)
        });
      }
    });

    // Object removed
    this.fabricCanvas.on('object:removed', (e) => {
      if (!e.target.__skipHistory) {
        this.addToHistory({
          type: 'remove',
          page: this.currentPage,
          object: this.serializeObject(e.target)
        });
      }
    });
  }

  restoreAnnotationsForPage(pageNumber) {
    // Clear current objects
    this.fabricCanvas.clear();

    // Restore saved annotations for this page
    const pageAnnotations = this.annotations.get(pageNumber) || [];
    
    // First pass: add covers (they need to be at the back)
    const covers = pageAnnotations.filter(a => a.customType === 'text-cover');
    const others = pageAnnotations.filter(a => a.customType !== 'text-cover');
    
    covers.forEach(annotation => {
      const obj = this.deserializeObject(annotation);
      if (obj) {
        obj.__skipHistory = true;
        this.fabricCanvas.add(obj);
        delete obj.__skipHistory;
      }
    });
    
    // Second pass: add other annotations on top
    others.forEach(annotation => {
      const obj = this.deserializeObject(annotation);
      if (obj) {
        obj.__skipHistory = true;
        this.fabricCanvas.add(obj);
        delete obj.__skipHistory;
      }
    });

    this.fabricCanvas.renderAll();
  }

  saveCurrentPageAnnotations() {
    const objects = this.fabricCanvas.getObjects();
    const serialized = objects.map(obj => this.serializeObject(obj));
    this.annotations.set(this.currentPage, serialized);
  }

  // ============================================
  // Text Editing
  // ============================================

  addTextBox(options = {}) {
    const defaultOptions = {
      left: 100,
      top: 100,
      width: 200,
      fontSize: 16,
      fontFamily: 'Helvetica',
      fill: '#000000',
      text: 'New Text'
    };

    const textOptions = { ...defaultOptions, ...options };

    const textbox = new fabric.Textbox(textOptions.text, {
      left: textOptions.left,
      top: textOptions.top,
      width: textOptions.width,
      fontSize: textOptions.fontSize,
      fontFamily: textOptions.fontFamily,
      fill: textOptions.fill,
      editable: true,
      selectable: true,
      hasControls: true,
      hasBorders: true,
      borderColor: '#2196F3',
      cornerColor: '#2196F3',
      cornerSize: 8,
      transparentCorners: false,
      editingBorderColor: '#FF5722'
    });

    // Add metadata for PDF export
    textbox.customType = 'text-edit';
    textbox.pageNumber = this.currentPage;

    this.fabricCanvas.add(textbox);
    this.fabricCanvas.setActiveObject(textbox);
    textbox.enterEditing();
    textbox.selectAll();

    this.fabricCanvas.renderAll();

    return textbox;
  }

  editTextBox(textbox, newText) {
    if (textbox && textbox.type === 'textbox') {
      textbox.set('text', newText);
      this.fabricCanvas.renderAll();
      this.emitStateChange('text-edited', { textbox });
    }
  }

  deleteSelectedObjects() {
    const activeObjects = this.fabricCanvas.getActiveObjects();
    if (activeObjects.length > 0) {
      activeObjects.forEach(obj => {
        this.fabricCanvas.remove(obj);
      });
      this.fabricCanvas.discardActiveObject();
      this.fabricCanvas.renderAll();
    }
  }

  // ============================================
  // Annotation Tools
  // ============================================

  addHighlight(x, y, width, height, color = '#FFFF00', opacity = 0.3) {
    const rect = new fabric.Rect({
      left: x,
      top: y,
      width: width,
      height: height,
      fill: color,
      opacity: opacity,
      selectable: true,
      hasControls: true,
      hasBorders: true,
      cornerSize: 6,
      transparentCorners: false
    });

    rect.customType = 'highlight';
    rect.pageNumber = this.currentPage;

    this.fabricCanvas.add(rect);
    this.fabricCanvas.renderAll();

    return rect;
  }

  addRectangle(x, y, width, height, options = {}) {
    const rect = new fabric.Rect({
      left: x,
      top: y,
      width: width,
      height: height,
      fill: options.fill || 'transparent',
      stroke: options.stroke || '#FF0000',
      strokeWidth: options.strokeWidth || 2,
      selectable: true,
      hasControls: true,
      hasBorders: true
    });

    rect.customType = 'rectangle';
    rect.pageNumber = this.currentPage;

    this.fabricCanvas.add(rect);
    this.fabricCanvas.renderAll();

    return rect;
  }

  addLine(x1, y1, x2, y2, options = {}) {
    const line = new fabric.Line([x1, y1, x2, y2], {
      stroke: options.stroke || '#FF0000',
      strokeWidth: options.strokeWidth || 2,
      selectable: true,
      hasControls: true,
      hasBorders: true
    });

    line.customType = 'line';
    line.pageNumber = this.currentPage;

    this.fabricCanvas.add(line);
    this.fabricCanvas.renderAll();

    return line;
  }

  addCircle(x, y, radius, options = {}) {
    const circle = new fabric.Circle({
      left: x - radius,
      top: y - radius,
      radius: radius,
      fill: options.fill || 'transparent',
      stroke: options.stroke || '#FF0000',
      strokeWidth: options.strokeWidth || 2,
      selectable: true,
      hasControls: true,
      hasBorders: true
    });

    circle.customType = 'circle';
    circle.pageNumber = this.currentPage;

    this.fabricCanvas.add(circle);
    this.fabricCanvas.renderAll();

    return circle;
  }

  // ============================================
  // PDF Modification (Layer 3)
  // ============================================

  async applyAnnotationsToPDF() {
    try {
      // Save current page annotations first
      this.saveCurrentPageAnnotations();

      // Apply all annotations to the actual PDF
      for (let pageNum = 1; pageNum <= this.totalPages; pageNum++) {
        const pageAnnotations = this.annotations.get(pageNum) || [];
        if (pageAnnotations.length === 0) continue;

        const page = this.pdfLibDoc.getPages()[pageNum - 1];
        const { width, height } = page.getSize();
        const pageScale = this.getViewportScaleForPage(pageNum);

        for (const annotation of pageAnnotations) {
          await this.applyAnnotationToPage(page, annotation, width, height, pageScale);
        }
      }

      this.emitStateChange('annotations-applied');
      return { success: true };

    } catch (error) {
      console.error('Error applying annotations:', error);
      this.emitError('Failed to apply annotations', error);
      return { success: false, error: error.message };
    }
  }

  getViewportScaleForPage(pageNumber) {
    const textItems = this.textObjects.get(pageNumber) || [];
    for (const item of textItems) {
      const scale = parseFloat(item.element?.dataset?.scale);
      if (Number.isFinite(scale) && scale > 0) {
        return scale;
      }
    }
    return this.scale || 1;
  }

  async applyAnnotationToPage(page, annotation, pageWidth, pageHeight, pageScale = 1) {
    try {
      // Skip temporary editing covers
      if (annotation.customType === 'editing-cover') {
        return;
      }

      const top = annotation.top || 0;
      const height = annotation.height || 0;
      const fontSize = annotation.fontSize || 12;
      const annotationScale = annotation.sourceScale || pageScale || 1;
      const scale = annotationScale || 1;

      // Convert Fabric.js coordinates to PDF coordinates
      const pdfYForRect = pageHeight - (top / scale) - (height / scale);
      const pdfYForText = pageHeight - (top / scale) - ((annotation.fontSize || height || fontSize) / scale);

      switch (annotation.customType) {
        case 'text-edit':
        case 'replacement-text':
          // Add text to PDF
          await this.addTextToPDF(page, annotation, pdfYForText, scale);
          break;

        case 'text-cover':
          this.addCoverToPDF(page, annotation, pdfYForRect, scale);
          break;

        case 'highlight':
          // Add highlight annotation
          this.addHighlightToPDF(page, annotation, pdfYForRect, scale);
          break;

        case 'rectangle':
          // Add rectangle shape
          this.addRectangleToPDF(page, annotation, pdfYForRect, scale);
          break;

        case 'line':
          // Add line
          this.addLineToPDF(page, annotation);
          break;

        case 'circle':
          // Add circle
          this.addCircleToPDF(page, annotation, pdfYForRect, scale);
          break;

        default:
          // Handle generic Fabric objects based on type
          if (annotation.type === 'textbox' && annotation.text) {
            await this.addTextToPDF(page, annotation, pdfYForText, scale);
          } else if (annotation.type === 'rect') {
            if (annotation.opacity && annotation.opacity < 1) {
              this.addHighlightToPDF(page, annotation, pdfYForRect, scale);
            } else {
              this.addRectangleToPDF(page, annotation, pdfYForRect, scale);
            }
          } else if (annotation.type === 'line') {
            this.addLineToPDF(page, annotation);
          } else if (annotation.type === 'circle') {
            this.addCircleToPDF(page, annotation, pdfYForRect, scale);
          }
      }
    } catch (error) {
      console.error('Error applying annotation to page:', error);
    }
  }

  async addTextToPDF(page, textAnnotation, pdfY, scale = 1) {
    try {
      const fontName = this.mapFontName(textAnnotation.fontFamily);
      let font;

      // Embed standard fonts
      switch (fontName) {
        case 'Helvetica':
          font = await this.pdfLibDoc.embedFont(PDFLib.StandardFonts.Helvetica);
          break;
        case 'Times-Roman':
          font = await this.pdfLibDoc.embedFont(PDFLib.StandardFonts.TimesRoman);
          break;
        case 'Courier':
          font = await this.pdfLibDoc.embedFont(PDFLib.StandardFonts.Courier);
          break;
        default:
          font = await this.pdfLibDoc.embedFont(PDFLib.StandardFonts.Helvetica);
      }

      const color = this.hexToRgb(textAnnotation.fill);
      const sanitizedText = typeof textAnnotation.text === 'string'
        ? textAnnotation.text.normalize('NFC')
        : '';
      const drawScale = scale || 1;
      const baseX = (textAnnotation.left || 0) / drawScale;
      const baseFontSize = (textAnnotation.fontSize || 12) / drawScale;

      // FIX: User-edited text should NEVER be reversed
      // The isReversed flag was for detecting original PDF text transformations,
      // but when users edit text, they type normal left-to-right text
      // So we should always write the text as-is without reversing
      const textToWrite = sanitizedText;
      const drawX = baseX;

      page.drawText(textToWrite, {
        x: drawX,
        y: pdfY,
        size: baseFontSize,
        font: font,
        color: PDFLib.rgb(color.r / 255, color.g / 255, color.b / 255)
      });
    } catch (error) {
      console.error('Error adding text to PDF:', error);
    }
  }

  addHighlightToPDF(page, highlightAnnotation, pdfY, scale = 1) {
    const color = this.hexToRgb(highlightAnnotation.fill || '#FFFF00');
    const drawScale = scale || 1;

    page.drawRectangle({
      x: (highlightAnnotation.left || 0) / drawScale,
      y: pdfY,
      width: (highlightAnnotation.width || 100) / drawScale,
      height: (highlightAnnotation.height || 20) / drawScale,
      color: PDFLib.rgb(color.r / 255, color.g / 255, color.b / 255),
      opacity: highlightAnnotation.opacity !== undefined ? highlightAnnotation.opacity : 0.3
    });
  }

  addCoverToPDF(page, coverAnnotation, pdfY, scale = 1) {
    const color = this.hexToRgb(coverAnnotation.fill || '#FFFFFF');
    const drawScale = scale || 1;

    page.drawRectangle({
      x: (coverAnnotation.left || 0) / drawScale,
      y: pdfY,
      width: (coverAnnotation.width || 100) / drawScale,
      height: (coverAnnotation.height || 20) / drawScale,
      color: PDFLib.rgb(color.r / 255, color.g / 255, color.b / 255),
      opacity: coverAnnotation.opacity !== undefined ? coverAnnotation.opacity : 1
    });
  }

  addRectangleToPDF(page, rectAnnotation, pdfY, scale = 1) {
    const strokeColor = this.hexToRgb(rectAnnotation.stroke || '#FF0000');
    const drawScale = scale || 1;

    page.drawRectangle({
      x: (rectAnnotation.left || 0) / drawScale,
      y: pdfY,
      width: (rectAnnotation.width || 100) / drawScale,
      height: (rectAnnotation.height || 100) / drawScale,
      borderColor: PDFLib.rgb(strokeColor.r / 255, strokeColor.g / 255, strokeColor.b / 255),
      borderWidth: rectAnnotation.strokeWidth || 2
    });
  }

  addLineToPDF(page, lineAnnotation) {
    const { height } = page.getSize();
    const strokeColor = this.hexToRgb(lineAnnotation.stroke || '#FF0000');

    // Use serialized absolute coordinates if available
    const x1 = lineAnnotation.x1 !== undefined ? lineAnnotation.x1 : (lineAnnotation.left || 0);
    const y1 = lineAnnotation.y1 !== undefined ? lineAnnotation.y1 : (lineAnnotation.top || 0);
    const x2 = lineAnnotation.x2 !== undefined ? lineAnnotation.x2 : ((lineAnnotation.left || 0) + (lineAnnotation.width || 0));
    const y2 = lineAnnotation.y2 !== undefined ? lineAnnotation.y2 : ((lineAnnotation.top || 0) + (lineAnnotation.height || 0));

    // Convert to PDF coordinate system (origin at bottom-left)
    const pdfY1 = height - y1;
    const pdfY2 = height - y2;

    page.drawLine({
      start: { x: x1, y: pdfY1 },
      end: { x: x2, y: pdfY2 },
      thickness: lineAnnotation.strokeWidth || 2,
      color: PDFLib.rgb(strokeColor.r / 255, strokeColor.g / 255, strokeColor.b / 255)
    });
  }

  addCircleToPDF(page, circleAnnotation, pdfY, scale = 1) {
    const strokeColor = this.hexToRgb(circleAnnotation.stroke || '#FF0000');
    const drawScale = scale || 1;
    const radius = (circleAnnotation.radius || 50) / drawScale;

    page.drawCircle({
      x: ((circleAnnotation.left || 0) / drawScale) + radius,
      y: pdfY + radius,
      size: radius,
      borderColor: PDFLib.rgb(strokeColor.r / 255, strokeColor.g / 255, strokeColor.b / 255),
      borderWidth: circleAnnotation.strokeWidth || 2
    });
  }

  // ============================================
  // Document Saving
  // ============================================

  async save() {
    try {
      // Apply all annotations to PDF before saving
      await this.applyAnnotationsToPDF();

      // Save the PDF
      const pdfBytes = await this.pdfLibDoc.save();

      this.emitStateChange('document-saved');
      return { success: true, pdfBytes };

    } catch (error) {
      console.error('Error saving document:', error);
      this.emitError('Failed to save document', error);
      return { success: false, error: error.message };
    }
  }

  // ============================================
  // History Management
  // ============================================

  addToHistory(action) {
    // Remove any actions after current index
    this.history = this.history.slice(0, this.historyIndex + 1);

    // Add new action
    this.history.push(action);
    this.historyIndex++;

    // Limit history size
    if (this.history.length > 50) {
      this.history.shift();
      this.historyIndex--;
    }

    this.emitStateChange('history-changed', {
      canUndo: this.canUndo(),
      canRedo: this.canRedo()
    });
  }

  canUndo() {
    return this.historyIndex >= 0;
  }

  canRedo() {
    return this.historyIndex < this.history.length - 1;
  }

  undo() {
    if (!this.canUndo()) return;

    const action = this.history[this.historyIndex];
    this.historyIndex--;

    // Revert action
    this.revertAction(action);

    this.emitStateChange('history-changed', {
      canUndo: this.canUndo(),
      canRedo: this.canRedo()
    });
  }

  redo() {
    if (!this.canRedo()) return;

    this.historyIndex++;
    const action = this.history[this.historyIndex];

    // Reapply action
    this.applyAction(action);

    this.emitStateChange('history-changed', {
      canUndo: this.canUndo(),
      canRedo: this.canRedo()
    });
  }

  revertAction(action) {
    // Implementation depends on action type
    console.log('Reverting action:', action);
  }

  applyAction(action) {
    // Implementation depends on action type
    console.log('Applying action:', action);
  }

  // ============================================
  // Utility Methods
  // ============================================

  serializeObject(obj) {
    if (!obj) return null;
    
    // Handle line coordinates properly - Fabric.js lines use different coordinate system
    let x1, y1, x2, y2;
    if (obj.type === 'line') {
      // Get the actual line coordinates from Fabric.js line object
      const points = obj.calcLinePoints ? obj.calcLinePoints() : { x1: 0, y1: 0, x2: obj.width || 0, y2: obj.height || 0 };
      x1 = (obj.left || 0) + (points.x1 || 0);
      y1 = (obj.top || 0) + (points.y1 || 0);
      x2 = (obj.left || 0) + (points.x2 || 0);
      y2 = (obj.top || 0) + (points.y2 || 0);
    }

    return {
      type: obj.type,
      customType: obj.customType,
      pageNumber: obj.pageNumber,
      left: obj.left,
      top: obj.top,
      width: obj.type === 'textbox' ? obj.width : (obj.width * (obj.scaleX || 1)),
      height: obj.type === 'textbox' ? obj.height : (obj.height * (obj.scaleY || 1)),
      scaleX: obj.scaleX || 1,
      scaleY: obj.scaleY || 1,
      angle: obj.angle || 0,
      fill: obj.fill,
      stroke: obj.stroke,
      strokeWidth: obj.strokeWidth,
      opacity: obj.opacity !== undefined ? obj.opacity : 1,
      text: obj.text,
      fontSize: obj.fontSize,
      fontFamily: obj.fontFamily,
      lineHeight: obj.lineHeight,
      // Line specific - use calculated coordinates
      x1: obj.type === 'line' ? x1 : obj.x1,
      y1: obj.type === 'line' ? y1 : obj.y1,
      x2: obj.type === 'line' ? x2 : obj.x2,
      y2: obj.type === 'line' ? y2 : obj.y2,
      // Circle specific
      radius: obj.radius,
      // Text replacement specific - CRITICAL for persistence
      itemIndices: obj.itemIndices ? [...obj.itemIndices] : undefined,
      itemIndex: obj.itemIndex,
      originalText: obj.originalText,
      sourceScale: obj.sourceScale,
      isReversed: obj.isReversed,
      sourceTextWidth: obj.sourceTextWidth,
      // Block ID for block text replacements
      blockId: obj.blockId,
      // Interaction state
      selectable: obj.selectable,
      evented: obj.evented
    };
  }

  deserializeObject(data) {
    if (!data || !data.type) return null;
    
    let obj;

    try {
      switch (data.type) {
        case 'textbox':
          obj = new fabric.Textbox(data.text || '', {
            left: data.left || 0,
            top: data.top || 0,
            width: data.width || 200,
            fontSize: data.fontSize || 12,
            fontFamily: data.fontFamily || 'Helvetica',
            fill: data.fill || '#000000',
            lineHeight: data.lineHeight || 1,
            editable: true,
            selectable: data.selectable !== false,
            hasControls: true,
            hasBorders: true
          });
          break;

        case 'rect':
          obj = new fabric.Rect({
            left: data.left || 0,
            top: data.top || 0,
            width: data.width || 100,
            height: data.height || 100,
            fill: data.fill || 'transparent',
            stroke: data.stroke || '#FF0000',
            strokeWidth: data.strokeWidth || 2,
            opacity: data.opacity !== undefined ? data.opacity : 1,
            selectable: data.selectable !== false,
            hasControls: true,
            hasBorders: true
          });
          break;

        case 'line':
          // Reconstruct line from absolute coordinates
          const lineX1 = data.x1 !== undefined ? data.x1 : (data.left || 0);
          const lineY1 = data.y1 !== undefined ? data.y1 : (data.top || 0);
          const lineX2 = data.x2 !== undefined ? data.x2 : (data.left || 0) + (data.width || 100);
          const lineY2 = data.y2 !== undefined ? data.y2 : (data.top || 0) + (data.height || 100);
          
          obj = new fabric.Line([lineX1, lineY1, lineX2, lineY2], {
            stroke: data.stroke || '#FF0000',
            strokeWidth: data.strokeWidth || 2,
            selectable: data.selectable !== false,
            hasControls: true,
            hasBorders: true
          });
          break;

        case 'circle':
          obj = new fabric.Circle({
            left: data.left || 0,
            top: data.top || 0,
            radius: data.radius || 50,
            fill: data.fill || 'transparent',
            stroke: data.stroke || '#FF0000',
            strokeWidth: data.strokeWidth || 2,
            selectable: data.selectable !== false,
            hasControls: true,
            hasBorders: true
          });
          break;

        default:
          console.warn('Unknown object type for deserialization:', data.type);
          return null;
      }
    } catch (error) {
      console.error('Error deserializing object:', error, data);
      return null;
    }

    if (obj) {
      obj.customType = data.customType;
      obj.pageNumber = data.pageNumber;
      // Don't apply scaleX/scaleY as we've already scaled the dimensions
      obj.angle = data.angle || 0;
      // Restore text replacement specific properties - CRITICAL for persistence
      if (data.itemIndices) obj.itemIndices = [...data.itemIndices];
      if (data.itemIndex !== undefined) obj.itemIndex = data.itemIndex;
      if (data.originalText) obj.originalText = data.originalText;
      if (data.sourceScale) obj.sourceScale = data.sourceScale;
      if (data.isReversed !== undefined) obj.isReversed = data.isReversed;
      if (data.sourceTextWidth) obj.sourceTextWidth = data.sourceTextWidth;
      if (data.blockId) obj.blockId = data.blockId;
      // Restore interaction state for covers
      if (data.customType === 'text-cover' || data.customType === 'editing-cover') {
        obj.selectable = false;
        obj.evented = false;
      }
    }

    return obj;
  }

  hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : { r: 0, g: 0, b: 0 };
  }

  mapFontName(fabricFontName) {
    const fontMap = {
      'Helvetica': 'Helvetica',
      'Arial': 'Helvetica',
      'Times-Roman': 'Times-Roman',
      'TimesNewRoman': 'Times-Roman',
      'Times New Roman': 'Times-Roman',
      'Courier': 'Courier',
      'Courier New': 'Courier'
    };
    return fontMap[fabricFontName] || 'Helvetica';
  }

  emitStateChange(event, data = {}) {
    if (this.onStateChange) {
      this.onStateChange(event, data);
    }
  }

  emitError(message, error) {
    if (this.onError) {
      this.onError(message, error);
    }
  }

  // ============================================
  // Advanced Features (Using Web Workers)
  // ============================================

  async extractAllText(onProgress = null) {
    try {
      const textContent = await this.workerManager.extractText(
        this.pdfBytes,
        onProgress || this.onProgress
      );

      this.emitStateChange('text-extracted', { textContent });
      return { success: true, textContent };

    } catch (error) {
      console.error('Error extracting text:', error);
      this.emitError('Failed to extract text', error);
      return { success: false, error: error.message };
    }
  }

  async extractAllImages(onProgress = null) {
    try {
      const images = await this.workerManager.extractImages(
        this.pdfBytes,
        onProgress || this.onProgress
      );

      this.emitStateChange('images-extracted', { images });
      return { success: true, images };

    } catch (error) {
      console.error('Error extracting images:', error);
      this.emitError('Failed to extract images', error);
      return { success: false, error: error.message };
    }
  }

  async searchInDocument(query, caseSensitive = false, onProgress = null) {
    try {
      const results = await this.workerManager.searchText(
        this.pdfBytes,
        query,
        caseSensitive,
        onProgress || this.onProgress
      );

      this.emitStateChange('search-completed', { results });
      return { success: true, results };

    } catch (error) {
      console.error('Error searching:', error);
      this.emitError('Failed to search document', error);
      return { success: false, error: error.message };
    }
  }

  async generateThumbnails(scale = 0.2, onProgress = null) {
    try {
      const thumbnails = await this.workerManager.renderThumbnails(
        this.pdfBytes,
        scale,
        onProgress || this.onProgress
      );

      this.emitStateChange('thumbnails-generated', { thumbnails });
      return { success: true, thumbnails };

    } catch (error) {
      console.error('Error generating thumbnails:', error);
      this.emitError('Failed to generate thumbnails', error);
      return { success: false, error: error.message };
    }
  }

  // ============================================
  // Cleanup
  // ============================================

  /**
   * Cleanup any active editing state
   * Call this before switching tools or starting a new edit
   */
  cleanupActiveEditing() {
    // Clean up block editor if active
    if (this.activeBlockEditor) {
      try {
        this.activeBlockEditor.cleanup();
      } catch (e) {
        console.warn('Error cleaning up block editor:', e);
      }
      this.activeBlockEditor = null;
    }

    // Clean up any DOM editing covers
    const domCovers = document.querySelectorAll('.editing-cover-div');
    domCovers.forEach(cover => {
      try {
        cover.remove();
      } catch (e) {
        console.warn('Error removing DOM cover:', e);
      }
    });

    // Clean up any Fabric editing covers (temporary covers used during editing)
    if (this.fabricCanvas) {
      const editingCovers = this.fabricCanvas.getObjects().filter(
        obj => obj.customType === 'editing-cover'
      );
      editingCovers.forEach(cover => {
        this.fabricCanvas.remove(cover);
      });
    }

    // Reset any contentEditable elements in the text layer
    const editingItems = document.querySelectorAll('.text-item[contenteditable="true"]');
    editingItems.forEach(item => {
      item.contentEditable = 'false';
      item.classList.remove('editing');
    });

    // Clean up any block editors in the DOM
    const blockEditors = document.querySelectorAll('.text-block-editor');
    blockEditors.forEach(editor => {
      try {
        editor.remove();
      } catch (e) {
        console.warn('Error removing block editor:', e);
      }
    });

    // Render the canvas to reflect changes
    if (this.fabricCanvas) {
      this.fabricCanvas.renderAll();
    }

    console.log('Active editing state cleaned up');
  }

  destroy() {
    // Terminate worker
    if (this.workerManager) {
      this.workerManager.terminate();
    }

    // Clear Fabric canvas
    if (this.fabricCanvas) {
      this.fabricCanvas.dispose();
      this.fabricCanvas = null;
    }

    // Clear data
    this.pdfJsDoc = null;
    this.pdfLibDoc = null;
    this.pdfBytes = null;
    this.textObjects.clear();
    this.annotations.clear();
    this.modifications.clear();
    this.history = [];

    console.log('PDF Engine destroyed');
  }

  // ============================================
  // Getters
  // ============================================

  getCurrentPage() {
    return this.currentPage;
  }

  getTotalPages() {
    return this.totalPages;
  }

  getScale() {
    return this.scale;
  }

  setScale(scale) {
    this.scale = Math.max(0.5, Math.min(4, scale));
    return this.scale;
  }

  getFabricCanvas() {
    return this.fabricCanvas;
  }

  getSelectedObjects() {
    return this.fabricCanvas.getActiveObjects();
  }

  // ============================================
  // Page Rotation
  // ============================================

  async rotatePage(pageNumber, angle) {
    try {
      const currentRotation = this.pageRotations.get(pageNumber) || 0;
      const newRotation = (currentRotation + angle + 360) % 360;
      this.pageRotations.set(pageNumber, newRotation);

      console.log(`Rotating page ${pageNumber} by ${angle}° (new rotation: ${newRotation}°)`);
      
      return { success: true, rotation: newRotation };
    } catch (error) {
      console.error('Error rotating page:', error);
      return { success: false, error: error.message };
    }
  }
}

// Export for use in renderer
window.PDFEngine = PDFEngine;
