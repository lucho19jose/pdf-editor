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
          div.dataset.text = item.str;
          div.dataset.itemIndex = index;
          div.dataset.x = tx[4];
          div.dataset.y = (viewport.height - tx[5]);
          div.dataset.fontSize = fontSize;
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
            y: viewport.height - tx[5],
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
          div.style.top = (viewport.height - tx[5]) + 'px';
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
          div.dataset.y = (viewport.height - tx[5]);
          div.dataset.fontSize = fontSize;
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
            y: viewport.height - tx[5],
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

    const inputHandler = () => {
      hasUserInput = true;
    };

    divElement.addEventListener('input', inputHandler);

    // Handle when done editing
    const finishEditing = () => {
      const newText = divElement.textContent.trim();

      divElement.contentEditable = 'false';
      divElement.removeEventListener('input', inputHandler);

      const selection = window.getSelection();
      if (selection) selection.removeAllRanges();

      if (newText !== '' && (hasUserInput || newText !== originalText)) {
        // Text was changed - replace with Fabric overlay
        // Don't restore original styles - replaceTextInPDF will hide this element
        this.replaceTextInPDF(divElement, originalText, newText, viewport);
        divElement.dataset.text = newText;
      } else {
        // Restore original if empty or unchanged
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
      finishEditing();
      divElement.removeEventListener('blur', blurHandler);
      divElement.removeEventListener('keydown', keyHandler);
    };

    // Handle Enter key
    const keyHandler = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEditing();
        divElement.removeEventListener('blur', blurHandler);
        divElement.removeEventListener('keydown', keyHandler);
      } else if (e.key === 'Escape') {
        divElement.textContent = originalText;
        finishEditing();
        divElement.removeEventListener('blur', blurHandler);
        divElement.removeEventListener('keydown', keyHandler);
      }
    };

    divElement.addEventListener('blur', blurHandler);
    divElement.addEventListener('keydown', keyHandler);
  }

  replaceTextInPDF(divElement, oldText, newText, viewport) {
    const fontSize = parseFloat(divElement.dataset.fontSize);
    const angle = parseFloat(divElement.dataset.angle) || 0;

    // Get the bounding rect of the div element relative to the pdf container
    const divRect = divElement.getBoundingClientRect();
    const containerRect = this.textLayer.parentElement.getBoundingClientRect();

    // Prefer original text-layer coordinates to keep position stable after editing
    const dataX = parseFloat(divElement.dataset.x);
    const dataY = parseFloat(divElement.dataset.y);
    const itemIndex = Number.parseInt(divElement.dataset.itemIndex, 10);

    // Calculate position relative to the container
    const x = Number.isFinite(dataX) ? dataX : (divRect.left - containerRect.left);
    const y = Number.isFinite(dataY) ? dataY : (divRect.top - containerRect.top);
    const width = divRect.width;
    const height = divRect.height;

    console.log('📍 Text replacement position:', { x, y, width, height, fontSize });

    // Record replacement so it persists across re-renders
    const pageMods = this.modifications.get(this.currentPage) || [];
    pageMods.push({ x, y, width, height, oldText, newText, itemIndex });
    this.modifications.set(this.currentPage, pageMods);

    // IMPORTANT: Completely hide and clear the original text element in the text layer
    // This must happen before adding Fabric objects since text layer is on top (z-index: 600)
    divElement.textContent = ''; // Clear the text content
    divElement.style.cssText = 'visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; display: none !important;';
    divElement.classList.add('replaced');

    // Hide the original text in the PDF canvas by covering it with white rectangle
    const coverRect = new fabric.Rect({
      left: x - 2,
      top: y - 2,
      width: width + 4,
      height: height + 4,
      fill: 'white',
      stroke: 'white',
      strokeWidth: 0,
      selectable: false,
      evented: false
    });
    coverRect.customType = 'text-cover';
    coverRect.itemIndex = itemIndex; // Store reference for later removal if needed
    this.fabricCanvas.add(coverRect);
    // In Fabric.js 7.x, use sendObjectToBack on canvas or move the object
    if (this.fabricCanvas.sendObjectToBack) {
      this.fabricCanvas.sendObjectToBack(coverRect);
    } else {
      // Fallback: move to back by reordering
      this.fabricCanvas.moveTo(coverRect, 0);
    }

    // Add new text as Fabric textbox at the same position as the original text
    const textbox = new fabric.Textbox(newText, {
      left: x,
      top: y,
      fontSize: fontSize,
      fontFamily: 'Helvetica',
      fill: '#000000',
      width: Math.max(width + 50, 200),
      selectable: true,
      editable: true,
      hasControls: true
    });

    textbox.customType = 'replacement-text';
    textbox.originalText = oldText;
    textbox.itemIndex = itemIndex; // Store reference to original item

    this.fabricCanvas.add(textbox);
    this.fabricCanvas.renderAll();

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
    pageAnnotations.forEach(annotation => {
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

        for (const annotation of pageAnnotations) {
          await this.applyAnnotationToPage(page, annotation, width, height);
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

  async applyAnnotationToPage(page, annotation, pageWidth, pageHeight) {
    try {
      // Convert Fabric.js coordinates to PDF coordinates
      const pdfY = pageHeight - annotation.top - (annotation.height || 0);

      switch (annotation.customType) {
        case 'text-edit':
          // Add text to PDF
          await this.addTextToPDF(page, annotation, pdfY);
          break;

        case 'highlight':
          // Add highlight annotation
          this.addHighlightToPDF(page, annotation, pdfY);
          break;

        case 'rectangle':
          // Add rectangle shape
          this.addRectangleToPDF(page, annotation, pdfY);
          break;

        case 'line':
          // Add line
          this.addLineToPDF(page, annotation);
          break;

        case 'circle':
          // Add circle
          this.addCircleToPDF(page, annotation, pdfY);
          break;
      }
    } catch (error) {
      console.error('Error applying annotation to page:', error);
    }
  }

  async addTextToPDF(page, textAnnotation, pdfY) {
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

      page.drawText(textAnnotation.text, {
        x: textAnnotation.left,
        y: pdfY,
        size: textAnnotation.fontSize || 12,
        font: font,
        color: PDFLib.rgb(color.r / 255, color.g / 255, color.b / 255)
      });
    } catch (error) {
      console.error('Error adding text to PDF:', error);
    }
  }

  addHighlightToPDF(page, highlightAnnotation, pdfY) {
    const color = this.hexToRgb(highlightAnnotation.fill);

    page.drawRectangle({
      x: highlightAnnotation.left,
      y: pdfY,
      width: highlightAnnotation.width,
      height: highlightAnnotation.height,
      color: PDFLib.rgb(color.r / 255, color.g / 255, color.b / 255),
      opacity: highlightAnnotation.opacity || 0.3
    });
  }

  addRectangleToPDF(page, rectAnnotation, pdfY) {
    const strokeColor = this.hexToRgb(rectAnnotation.stroke);

    page.drawRectangle({
      x: rectAnnotation.left,
      y: pdfY,
      width: rectAnnotation.width,
      height: rectAnnotation.height,
      borderColor: PDFLib.rgb(strokeColor.r / 255, strokeColor.g / 255, strokeColor.b / 255),
      borderWidth: rectAnnotation.strokeWidth || 2
    });
  }

  addLineToPDF(page, lineAnnotation) {
    const { height } = page.getSize();
    const strokeColor = this.hexToRgb(lineAnnotation.stroke);

    const x1 = lineAnnotation.x1 || lineAnnotation.left;
    const y1 = height - (lineAnnotation.y1 || lineAnnotation.top);
    const x2 = lineAnnotation.x2 || (lineAnnotation.left + lineAnnotation.width);
    const y2 = height - (lineAnnotation.y2 || (lineAnnotation.top + lineAnnotation.height));

    page.drawLine({
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      thickness: lineAnnotation.strokeWidth || 2,
      color: PDFLib.rgb(strokeColor.r / 255, strokeColor.g / 255, strokeColor.b / 255)
    });
  }

  addCircleToPDF(page, circleAnnotation, pdfY) {
    const strokeColor = this.hexToRgb(circleAnnotation.stroke);
    const radius = circleAnnotation.radius || 50;

    page.drawCircle({
      x: circleAnnotation.left + radius,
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
    return {
      type: obj.type,
      customType: obj.customType,
      pageNumber: obj.pageNumber,
      left: obj.left,
      top: obj.top,
      width: obj.width,
      height: obj.height,
      scaleX: obj.scaleX,
      scaleY: obj.scaleY,
      angle: obj.angle,
      fill: obj.fill,
      stroke: obj.stroke,
      strokeWidth: obj.strokeWidth,
      opacity: obj.opacity,
      text: obj.text,
      fontSize: obj.fontSize,
      fontFamily: obj.fontFamily,
      // Line specific
      x1: obj.x1,
      y1: obj.y1,
      x2: obj.x2,
      y2: obj.y2,
      // Circle specific
      radius: obj.radius
    };
  }

  deserializeObject(data) {
    let obj;

    switch (data.type) {
      case 'textbox':
        obj = new fabric.Textbox(data.text || '', {
          left: data.left,
          top: data.top,
          width: data.width,
          fontSize: data.fontSize,
          fontFamily: data.fontFamily,
          fill: data.fill
        });
        break;

      case 'rect':
        obj = new fabric.Rect({
          left: data.left,
          top: data.top,
          width: data.width,
          height: data.height,
          fill: data.fill,
          stroke: data.stroke,
          strokeWidth: data.strokeWidth,
          opacity: data.opacity
        });
        break;

      case 'line':
        obj = new fabric.Line([data.x1, data.y1, data.x2, data.y2], {
          stroke: data.stroke,
          strokeWidth: data.strokeWidth
        });
        break;

      case 'circle':
        obj = new fabric.Circle({
          left: data.left,
          top: data.top,
          radius: data.radius,
          fill: data.fill,
          stroke: data.stroke,
          strokeWidth: data.strokeWidth
        });
        break;

      default:
        return null;
    }

    if (obj) {
      obj.customType = data.customType;
      obj.pageNumber = data.pageNumber;
      obj.scaleX = data.scaleX || 1;
      obj.scaleY = data.scaleY || 1;
      obj.angle = data.angle || 0;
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
}

// Export for use in renderer
window.PDFEngine = PDFEngine;
