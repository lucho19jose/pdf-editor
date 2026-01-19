// ============================================
// PDF Editor Pro - Web Version Renderer
// Using PDFEngine architecture with Web Workers
// ============================================

console.log('PDF Editor Pro - Web Renderer Loading...');

// ============================================
// Browser API Wrapper (replaces Electron API)
// ============================================
const browserAPI = {
  async openFile() {
    return new Promise((resolve) => {
      const input = document.getElementById('fileInput');

      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) {
          resolve(null);
          return;
        }

        try {
          const arrayBuffer = await file.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);

          resolve({
            data: bytes,
            name: file.name,
            path: null // No file path in browser
          });
        } catch (error) {
          console.error('Error reading file:', error);
          resolve(null);
        }

        // Reset input
        input.value = '';
      };

      input.click();
    });
  },

  async saveFile(fileName, pdfBytes) {
    try {
      // Create blob from PDF bytes
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });

      // Create download link
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
};

// ============================================
// Application State
// ============================================
const app = {
  engine: null,
  currentTool: 'select',
  filePath: null,
  fileName: null,
  isModified: false,
  scale: 1.5,
  currentPdfBytes: null, // Store current PDF bytes for saving

  // Drawing state
  isDrawing: false,
  drawStartX: 0,
  drawStartY: 0,
  tempShape: null
};

// Expose app to window for PDFEngine text click handlers
window.app = app;

// ============================================
// DOM Elements
// ============================================
const UI = {
  // File operations
  btnOpen: document.getElementById('btnOpen'),
  btnOpenWelcome: document.getElementById('btnOpenWelcome'),
  btnSave: document.getElementById('btnSave'),
  btnSaveAs: document.getElementById('btnSaveAs'),
  fileName: document.getElementById('fileName'),
  fileInput: document.getElementById('fileInput'),

  // Tools
  toolButtons: document.querySelectorAll('.tool-btn'),
  btnSelect: document.getElementById('btnSelect'),
  btnEdit: document.getElementById('btnEdit'),
  btnAddText: document.getElementById('btnAddText'),
  btnHighlight: document.getElementById('btnHighlight'),
  btnUnderline: document.getElementById('btnUnderline'),
  btnStrikeout: document.getElementById('btnStrikeout'),
  btnComment: document.getElementById('btnComment'),
  btnAddImage: document.getElementById('btnAddImage'),
  btnDrawLine: document.getElementById('btnDrawLine'),
  btnDrawRect: document.getElementById('btnDrawRect'),
  btnDrawCircle: document.getElementById('btnDrawCircle'),

  // Page operations
  btnRotateLeft: document.getElementById('btnRotateLeft'),
  btnRotateRight: document.getElementById('btnRotateRight'),
  btnDeletePage: document.getElementById('btnDeletePage'),

  // Zoom
  btnZoomIn: document.getElementById('btnZoomIn'),
  btnZoomOut: document.getElementById('btnZoomOut'),
  btnFitPage: document.getElementById('btnFitPage'),
  zoomLevel: document.getElementById('zoomLevel'),

  // Navigation
  btnPrevPage: document.getElementById('btnPrevPage'),
  btnNextPage: document.getElementById('btnNextPage'),
  currentPageInput: document.getElementById('currentPageInput'),
  totalPages: document.getElementById('totalPages'),

  // Containers
  welcomeScreen: document.getElementById('welcomeScreen'),
  pdfContainer: document.getElementById('pdfContainer'),
  pdfCanvas: document.getElementById('pdfCanvas'),
  fabricCanvas: document.getElementById('fabricCanvas'),
  textLayer: document.getElementById('textLayer'),
  annotationLayer: document.getElementById('annotationLayer'),

  // Edit toolbar
  editToolbar: document.getElementById('editToolbar'),
  fontFamily: document.getElementById('fontFamily'),
  fontSize: document.getElementById('fontSize'),
  textColor: document.getElementById('textColor'),
  highlightColor: document.getElementById('highlightColor'),

  // Status
  statusText: document.getElementById('statusText'),

  // Properties panel
  propPages: document.getElementById('propPages'),
  propSize: document.getElementById('propSize'),
  propertiesPanel: document.getElementById('propertiesPanel')
};

// ============================================
// Initialization
// ============================================
async function init() {
  console.log('Initializing PDF Editor Pro (Web Version)...');

  // Check required libraries
  if (typeof pdfjsLib === 'undefined') {
    setStatus('ERROR: PDF.js not loaded');
    console.error('PDF.js is not loaded');
    return;
  }

  if (typeof PDFLib === 'undefined') {
    setStatus('ERROR: pdf-lib not loaded');
    console.error('pdf-lib is not loaded');
    return;
  }

  if (typeof fabric === 'undefined') {
    setStatus('ERROR: Fabric.js not loaded');
    console.error('Fabric.js is not loaded');
    return;
  }

  if (typeof PDFEngine === 'undefined') {
    setStatus('ERROR: PDFEngine not loaded');
    console.error('PDFEngine is not loaded');
    return;
  }

  console.log('✓ All libraries loaded successfully');
  console.log('✓ PDF.js (with WebAssembly support): OK');
  console.log('✓ pdf-lib: OK');
  console.log('✓ Fabric.js: OK');
  console.log('✓ PDFEngine: OK');

  // Initialize PDF Engine
  app.engine = new PDFEngine();
  await app.engine.initialize(UI.pdfCanvas, UI.fabricCanvas, UI.textLayer);

  // Setup event handlers
  app.engine.onStateChange = handleEngineStateChange;
  app.engine.onError = handleEngineError;
  app.engine.onProgress = handleEngineProgress;

  // Setup UI event listeners
  setupEventListeners();

  setStatus('Ready - Open a PDF to start editing');
  console.log('✓ PDF Editor Pro (Web Version) initialized successfully');
}

// ============================================
// File Operations
// ============================================
async function openFile() {
  try {
    setStatus('Opening file...');
    const result = await browserAPI.openFile();

    if (result) {
      await loadPDF(result.data, result.name);
    } else {
      setStatus('Ready');
    }
  } catch (error) {
    console.error('Error opening file:', error);
    setStatus('Error opening file');
  }
}

async function loadPDF(bytes, fileName) {
  try {
    setStatus('Loading PDF...');

    // Store original bytes
    app.currentPdfBytes = bytes;

    // Load document with PDF Engine
    const result = await app.engine.loadDocument(bytes);

    if (!result.success) {
      setStatus('Error loading PDF: ' + result.error);
      return;
    }

    app.fileName = fileName;

    // Update UI
    UI.fileName.textContent = fileName;
    UI.totalPages.textContent = result.totalPages;
    UI.propPages.textContent = result.totalPages;

    // Calculate file size
    const sizeKB = Math.round(bytes.length / 1024);
    const sizeMB = (sizeKB / 1024).toFixed(2);
    UI.propSize.textContent = sizeKB < 1024 ? `${sizeKB} KB` : `${sizeMB} MB`;

    // Enable buttons
    UI.btnSave.disabled = false;
    UI.btnSaveAs.disabled = false;
    UI.btnRotateLeft.disabled = false;
    UI.btnRotateRight.disabled = false;
    UI.btnDeletePage.disabled = result.totalPages <= 1;

    // Show PDF container
    UI.welcomeScreen.style.display = 'none';
    UI.pdfContainer.style.display = 'block';
    UI.propertiesPanel.classList.add('visible');

    // Render first page
    await app.engine.renderPage(1);

    setStatus('PDF loaded successfully');
  } catch (error) {
    console.error('Error loading PDF:', error);
    setStatus('Error loading PDF: ' + error.message);
  }
}

async function saveFile() {
  if (!app.engine) return;

  try {
    setStatus('Saving PDF...');

    // Save PDF using engine
    const result = await app.engine.save();

    if (!result.success) {
      setStatus('Error saving: ' + result.error);
      return;
    }

    // Download file using browser API
    const saveResult = await browserAPI.saveFile(app.fileName || 'document.pdf', result.pdfBytes);

    if (saveResult.success) {
      app.isModified = false;
      setStatus('File downloaded successfully');
    } else {
      setStatus('Error downloading file: ' + saveResult.error);
    }
  } catch (error) {
    console.error('Error saving file:', error);
    setStatus('Error saving file: ' + error.message);
  }
}

async function saveFileAs() {
  // In browser, Save As is the same as Save (always prompts download)
  await saveFile();
}

// ============================================
// Tool Management
// ============================================
function setTool(toolName) {
  app.currentTool = toolName;

  // Update button states
  UI.toolButtons.forEach(btn => {
    const isActive = btn.dataset.tool === toolName;
    btn.classList.toggle('active', isActive);
  });

  // Show/hide edit toolbar
  const toolsWithToolbar = ['edit', 'addText', 'highlight', 'underline', 'strikeout'];
  UI.editToolbar.classList.toggle('visible', toolsWithToolbar.includes(toolName));

  // Update Fabric canvas interaction mode
  const fabricCanvas = app.engine.getFabricCanvas();
  if (fabricCanvas) {
    // Disable selection for annotation tools
    fabricCanvas.selection = toolName === 'select';

    // CRITICAL: Disable all Fabric interaction when in Edit mode (for inline text editing)
    if (toolName === 'edit') {
      fabricCanvas.selection = false;
      fabricCanvas.skipTargetFind = true; // Don't find targets on mouse events
      fabricCanvas.evented = false; // Disable all events
      fabricCanvas.forEachObject(obj => {
        obj.selectable = false;
        obj.evented = false;
      });
    } else {
      fabricCanvas.skipTargetFind = false;
      fabricCanvas.evented = true;
      fabricCanvas.forEachObject(obj => {
        obj.selectable = toolName === 'select';
        obj.evented = toolName === 'select';
      });
    }

    fabricCanvas.renderAll();
  }

  setStatus(`Tool: ${toolName}`);
}

// ============================================
// Editing Operations
// ============================================
function addText() {
  if (!app.engine) return;

  const fontSize = parseInt(UI.fontSize.value) || 16;
  const fontFamily = UI.fontFamily.value || 'Helvetica';
  const textColor = UI.textColor.value || '#000000';

  // Add text at center of canvas
  const canvas = app.engine.getFabricCanvas();
  const centerX = canvas.width / 2 - 100;
  const centerY = canvas.height / 2;

  app.engine.addTextBox({
    left: centerX,
    top: centerY,
    fontSize: fontSize,
    fontFamily: fontFamily,
    fill: textColor,
    text: 'Double-click to edit'
  });

  app.isModified = true;
  setStatus('Text added - double-click to edit');
}

function handleCanvasClick(event) {
  if (!app.engine) return;

  const rect = UI.pdfContainer.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  switch (app.currentTool) {
    case 'addText':
      const fontSize = parseInt(UI.fontSize.value) || 16;
      const fontFamily = UI.fontFamily.value || 'Helvetica';
      const textColor = UI.textColor.value || '#000000';

      app.engine.addTextBox({
        left: x,
        top: y,
        fontSize: fontSize,
        fontFamily: fontFamily,
        fill: textColor,
        text: 'New Text'
      });
      app.isModified = true;
      break;

    case 'highlight':
      // Find text at this position and highlight it
      const textDiv = findTextAtPosition(x, y);
      if (textDiv) {
        highlightText(textDiv);
      }
      break;
  }
}

function handleCanvasMouseDown(event) {
  if (!app.engine) return;

  const drawingTools = ['line', 'rectangle', 'circle'];
  if (!drawingTools.includes(app.currentTool)) return;

  const rect = UI.pdfContainer.getBoundingClientRect();
  app.drawStartX = event.clientX - rect.left;
  app.drawStartY = event.clientY - rect.top;
  app.isDrawing = true;
}

function handleCanvasMouseMove(event) {
  if (!app.isDrawing || !app.engine) return;

  // Preview shape while drawing (optional)
}

function handleCanvasMouseUp(event) {
  if (!app.isDrawing || !app.engine) return;

  const rect = UI.pdfContainer.getBoundingClientRect();
  const endX = event.clientX - rect.left;
  const endY = event.clientY - rect.top;

  const color = UI.textColor.value || '#FF0000';

  switch (app.currentTool) {
    case 'line':
      app.engine.addLine(app.drawStartX, app.drawStartY, endX, endY, {
        stroke: color,
        strokeWidth: 2
      });
      break;

    case 'rectangle':
      const width = endX - app.drawStartX;
      const height = endY - app.drawStartY;
      app.engine.addRectangle(
        Math.min(app.drawStartX, endX),
        Math.min(app.drawStartY, endY),
        Math.abs(width),
        Math.abs(height),
        { stroke: color, strokeWidth: 2 }
      );
      break;

    case 'circle':
      const radius = Math.sqrt(
        Math.pow(endX - app.drawStartX, 2) +
        Math.pow(endY - app.drawStartY, 2)
      );
      app.engine.addCircle(app.drawStartX, app.drawStartY, radius, {
        stroke: color,
        strokeWidth: 2
      });
      break;
  }

  app.isDrawing = false;
  app.isModified = true;
  setStatus('Shape added');
}

function findTextAtPosition(x, y) {
  const textItems = UI.textLayer.querySelectorAll('.text-item');

  for (const item of textItems) {
    const rect = item.getBoundingClientRect();
    const containerRect = UI.pdfContainer.getBoundingClientRect();

    const itemX = rect.left - containerRect.left;
    const itemY = rect.top - containerRect.top;
    const itemW = rect.width;
    const itemH = rect.height;

    if (x >= itemX && x <= itemX + itemW && y >= itemY && y <= itemY + itemH) {
      return item;
    }
  }

  return null;
}

function highlightText(textDiv) {
  const rect = textDiv.getBoundingClientRect();
  const containerRect = UI.pdfContainer.getBoundingClientRect();

  const x = rect.left - containerRect.left;
  const y = rect.top - containerRect.top;
  const width = rect.width;
  const height = rect.height;

  const color = UI.highlightColor.value || '#FFFF00';

  app.engine.addHighlight(x, y, width, height, color, 0.3);
  app.isModified = true;
  setStatus('Text highlighted');
}

function deleteSelected() {
  if (!app.engine) return;

  app.engine.deleteSelectedObjects();
  app.isModified = true;
  setStatus('Objects deleted');
}

// ============================================
// Page Operations
// ============================================
async function rotatePage(direction) {
  if (!app.engine) return;

  try {
    setStatus('Rotating page...');
    const currentPage = app.engine.getCurrentPage();

    // Rotate 90 degrees (direction: 1 for right, -1 for left)
    const result = await app.engine.rotatePage(currentPage, direction === 'right' ? 90 : -90);

    if (result.success) {
      app.isModified = true;
      setStatus('Page rotated');
      await app.engine.renderPage(currentPage);
    } else {
      setStatus('Error rotating page');
    }
  } catch (error) {
    console.error('Error rotating page:', error);
    setStatus('Error rotating page');
  }
}

// ============================================
// Navigation
// ============================================
async function goToPage(pageNum) {
  if (!app.engine) return;

  const totalPages = app.engine.getTotalPages();
  if (pageNum < 1 || pageNum > totalPages) return;

  // Save current page annotations
  app.engine.saveCurrentPageAnnotations();

  // Render new page
  await app.engine.renderPage(pageNum);

  // Update UI
  UI.currentPageInput.value = pageNum;
  UI.btnPrevPage.disabled = pageNum <= 1;
  UI.btnNextPage.disabled = pageNum >= totalPages;
}

function prevPage() {
  const currentPage = app.engine.getCurrentPage();
  goToPage(currentPage - 1);
}

function nextPage() {
  const currentPage = app.engine.getCurrentPage();
  goToPage(currentPage + 1);
}

// ============================================
// Zoom
// ============================================
function setZoom(scale) {
  if (!app.engine) return;

  app.scale = app.engine.setScale(scale);
  UI.zoomLevel.textContent = Math.round(app.scale * 100) + '%';

  // Re-render current page
  const currentPage = app.engine.getCurrentPage();
  app.engine.renderPage(currentPage);
}

function zoomIn() {
  setZoom(app.scale + 0.25);
}

function zoomOut() {
  setZoom(app.scale - 0.25);
}

function fitPage() {
  // Calculate appropriate scale
  const containerWidth = UI.pdfContainer.parentElement.clientWidth - 40;
  const containerHeight = UI.pdfContainer.parentElement.clientHeight - 40;

  const canvasWidth = UI.pdfCanvas.width;
  const canvasHeight = UI.pdfCanvas.height;

  const scaleX = containerWidth / canvasWidth;
  const scaleY = containerHeight / canvasHeight;

  setZoom(Math.min(scaleX, scaleY) * app.scale);
}

// ============================================
// Event Handlers
// ============================================
function handleEngineStateChange(event, data) {
  console.log('Engine state change:', event, data);

  switch (event) {
    case 'document-loaded':
      console.log('Document loaded');
      break;
    case 'page-rendered':
      console.log('Page rendered:', data.pageNumber);
      break;
    case 'object-modified':
    case 'object-added':
    case 'object-removed':
      app.isModified = true;
      break;
  }
}

function handleEngineError(message, error) {
  console.error('Engine error:', message, error);
  setStatus('Error: ' + message);
}

function handleEngineProgress(progress) {
  if (progress && progress.percent !== undefined) {
    setStatus(`Processing... ${Math.round(progress.percent)}%`);
  }
}

// ============================================
// Event Listeners Setup
// ============================================
function setupEventListeners() {
  console.log('Setting up event listeners...');

  // File operations
  if (UI.btnOpen) UI.btnOpen.addEventListener('click', openFile);
  if (UI.btnOpenWelcome) UI.btnOpenWelcome.addEventListener('click', openFile);
  if (UI.btnSave) UI.btnSave.addEventListener('click', saveFile);
  if (UI.btnSaveAs) UI.btnSaveAs.addEventListener('click', saveFileAs);

  // Tool selection
  if (UI.btnSelect) UI.btnSelect.addEventListener('click', () => setTool('select'));
  if (UI.btnEdit) UI.btnEdit.addEventListener('click', () => setTool('edit'));
  if (UI.btnAddText) UI.btnAddText.addEventListener('click', () => setTool('addText'));
  if (UI.btnHighlight) UI.btnHighlight.addEventListener('click', () => setTool('highlight'));
  if (UI.btnUnderline) UI.btnUnderline.addEventListener('click', () => setTool('underline'));
  if (UI.btnStrikeout) UI.btnStrikeout.addEventListener('click', () => setTool('strikeout'));
  if (UI.btnComment) UI.btnComment.addEventListener('click', () => setTool('comment'));
  if (UI.btnAddImage) UI.btnAddImage.addEventListener('click', () => setTool('addImage'));
  if (UI.btnDrawLine) UI.btnDrawLine.addEventListener('click', () => setTool('line'));
  if (UI.btnDrawRect) UI.btnDrawRect.addEventListener('click', () => setTool('rectangle'));
  if (UI.btnDrawCircle) UI.btnDrawCircle.addEventListener('click', () => setTool('circle'));

  // Page operations
  if (UI.btnRotateLeft) UI.btnRotateLeft.addEventListener('click', () => rotatePage('left'));
  if (UI.btnRotateRight) UI.btnRotateRight.addEventListener('click', () => rotatePage('right'));

  // Zoom
  if (UI.btnZoomIn) UI.btnZoomIn.addEventListener('click', zoomIn);
  if (UI.btnZoomOut) UI.btnZoomOut.addEventListener('click', zoomOut);
  if (UI.btnFitPage) UI.btnFitPage.addEventListener('click', fitPage);

  // Navigation
  if (UI.btnPrevPage) UI.btnPrevPage.addEventListener('click', prevPage);
  if (UI.btnNextPage) UI.btnNextPage.addEventListener('click', nextPage);
  if (UI.currentPageInput) {
    UI.currentPageInput.addEventListener('change', (e) => {
      goToPage(parseInt(e.target.value) || 1);
    });
  }

  // Canvas interactions
  if (UI.pdfContainer) {
    UI.pdfContainer.addEventListener('click', handleCanvasClick);
    UI.pdfContainer.addEventListener('mousedown', handleCanvasMouseDown);
    UI.pdfContainer.addEventListener('mousemove', handleCanvasMouseMove);
    UI.pdfContainer.addEventListener('mouseup', handleCanvasMouseUp);
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key === 'o') {
      e.preventDefault();
      openFile();
    } else if (ctrl && e.key === 's') {
      e.preventDefault();
      saveFile();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === 'v') {
      setTool('select');
    } else if (e.key === 'e') {
      setTool('edit');
    } else if (e.key === 't') {
      setTool('addText');
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomIn();
    } else if (e.key === '-') {
      e.preventDefault();
      zoomOut();
    }
  });

  // Drag and drop support
  document.body.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  document.body.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();

    const files = e.dataTransfer.files;
    if (files.length > 0 && files[0].type === 'application/pdf') {
      const file = files[0];
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      await loadPDF(bytes, file.name);
    }
  });

  console.log('✓ Event listeners setup complete');
}

// ============================================
// UI Helpers
// ============================================
function setStatus(message) {
  if (UI.statusText) {
    UI.statusText.textContent = message;
  }
  console.log('Status:', message);
}

// ============================================
// Initialize on DOM Ready
// ============================================
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

console.log('✓ PDF Editor Pro - Web Renderer loaded');
