// ============================================
// PDF Editor Pro - Vue.js Application
// Full Vue.js migration with reactive state management
// ============================================

const { createApp, ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } = Vue;

// ============================================
// Main App Component
// ============================================
const App = {
  name: 'PDFEditorApp',
  components: {
    MainToolbar: window.MainToolbar,
    EditToolbar: window.EditToolbar,
    PDFViewer: window.PDFViewer,
    Sidebar: window.Sidebar,
    PropertiesPanel: window.PropertiesPanel,
    StatusBar: window.StatusBar
  },

  setup() {
    // Use PDF Engine composable
    const pdfEngine = usePDFEngine();

    // Local state
    const sidebarCollapsed = ref(false);
    const propertiesPanelVisible = ref(false);
    const fileInputRef = ref(null);

    // Computed properties from stores
    const documentLoaded = computed(() => documentStore.loaded);
    const fileName = computed(() => documentStore.fileName);
    const currentPage = computed(() => documentStore.currentPage);
    const totalPages = computed(() => documentStore.totalPages);
    const scale = computed(() => documentStore.scale);
    const zoomLevel = computed(() => Math.round(scale.value * 100));
    const fileSize = computed(() => documentActions.getFileSizeFormatted());
    const isModified = computed(() => documentStore.isModified);

    const currentTool = computed(() => editorStore.currentTool);
    const showEditToolbar = computed(() => editorStore.showEditToolbar);
    const statusText = computed(() => editorStore.statusMessage);
    const fontFamily = computed(() => editorStore.fontFamily);
    const fontSize = computed(() => editorStore.fontSize);
    const textColor = computed(() => editorStore.textColor);
    const highlightColor = computed(() => editorStore.highlightColor);
    const opacity = computed(() => Math.round(editorStore.opacity * 100));

    // ============================================
    // File Operations
    // ============================================
    const openFile = () => {
      // Create hidden file input
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pdf';
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        try {
          editorActions.setStatus('Opening file...');
          const arrayBuffer = await file.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);

          const result = await pdfEngine.loadDocument(bytes, file.name);

          if (result.success) {
            await pdfEngine.renderPage(1);
            propertiesPanelVisible.value = true;
          }
        } catch (error) {
          console.error('Error opening file:', error);
          editorActions.setStatus('Error opening file');
        }
      };
      input.click();
    };

    const saveFile = async () => {
      try {
        editorActions.setStatus('Saving PDF...');
        const result = await pdfEngine.save();

        if (result.success) {
          // Download the file
          const blob = new Blob([result.pdfBytes], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName.value || 'document.pdf';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          editorActions.setStatus('File downloaded successfully');
        }
      } catch (error) {
        console.error('Error saving file:', error);
        editorActions.setStatus('Error saving file');
      }
    };

    const saveFileAs = () => {
      // In browser, Save As is same as Save
      saveFile();
    };

    // ============================================
    // Tool Operations
    // ============================================
    const setTool = (tool) => {
      editorActions.setTool(tool);

      // Update Fabric canvas interaction
      const fabricCanvas = pdfEngine.getFabricCanvas();
      if (fabricCanvas) {
        if (tool === 'edit') {
          fabricCanvas.selection = false;
          fabricCanvas.skipTargetFind = true;
          fabricCanvas.evented = false;
          fabricCanvas.forEachObject(obj => {
            obj.selectable = false;
            obj.evented = false;
          });
        } else {
          fabricCanvas.skipTargetFind = false;
          fabricCanvas.evented = true;
          fabricCanvas.selection = tool === 'select';
          fabricCanvas.forEachObject(obj => {
            if (obj.customType !== 'text-cover' && obj.customType !== 'editing-cover') {
              obj.selectable = tool === 'select';
              obj.evented = tool === 'select';
            }
          });
        }
        fabricCanvas.renderAll();
      }
    };

    // ============================================
    // Navigation
    // ============================================
    const goToPage = async (pageNum) => {
      if (pageNum < 1 || pageNum > totalPages.value) return;
      await pdfEngine.renderPage(pageNum);
    };

    const prevPage = async () => {
      if (currentPage.value > 1) {
        await goToPage(currentPage.value - 1);
      }
    };

    const nextPage = async () => {
      if (currentPage.value < totalPages.value) {
        await goToPage(currentPage.value + 1);
      }
    };

    // ============================================
    // Zoom
    // ============================================
    const zoomIn = () => {
      const newScale = pdfEngine.setScale(scale.value + 0.25);
      pdfEngine.renderPage(currentPage.value);
    };

    const zoomOut = () => {
      const newScale = pdfEngine.setScale(scale.value - 0.25);
      pdfEngine.renderPage(currentPage.value);
    };

    const fitPage = () => {
      // Calculate fit scale (simplified)
      const containerWidth = window.innerWidth - 480; // Approximate sidebar widths
      const containerHeight = window.innerHeight - 200;
      // Use a reasonable default
      pdfEngine.setScale(1.0);
      pdfEngine.renderPage(currentPage.value);
    };

    // ============================================
    // Page Operations
    // ============================================
    const rotateLeft = async () => {
      await pdfEngine.rotatePage('left');
    };

    const rotateRight = async () => {
      await pdfEngine.rotatePage('right');
    };

    const deletePage = () => {
      // TODO: Implement page deletion
      editorActions.setStatus('Page deletion not yet implemented');
    };

    // ============================================
    // Canvas Event Handlers
    // ============================================
    const handleCanvasClick = ({ x, y, tool }) => {
      const engine = pdfEngine.engine.value;
      if (!engine) return;

      switch (tool) {
        case 'addText':
          engine.addTextBox({
            left: x,
            top: y,
            fontSize: fontSize.value,
            fontFamily: fontFamily.value,
            fill: textColor.value,
            text: 'New Text'
          });
          documentActions.markModified();
          break;

        case 'highlight':
          // Find text at position and highlight
          const textDiv = findTextAtPosition(x, y);
          if (textDiv) {
            const rect = textDiv.getBoundingClientRect();
            const containerRect = document.getElementById('pdfContainer')?.getBoundingClientRect() || { left: 0, top: 0 };
            engine.addHighlight(
              rect.left - containerRect.left,
              rect.top - containerRect.top,
              rect.width,
              rect.height,
              highlightColor.value,
              0.3
            );
            documentActions.markModified();
          }
          break;
      }
    };

    const handleDrawingEnd = ({ startX, startY, endX, endY, tool }) => {
      const engine = pdfEngine.engine.value;
      if (!engine) return;

      const color = editorStore.strokeColor;

      switch (tool) {
        case 'line':
          engine.addLine(startX, startY, endX, endY, {
            stroke: color,
            strokeWidth: editorStore.strokeWidth
          });
          break;

        case 'rectangle':
          const width = endX - startX;
          const height = endY - startY;
          engine.addRectangle(
            Math.min(startX, endX),
            Math.min(startY, endY),
            Math.abs(width),
            Math.abs(height),
            { stroke: color, strokeWidth: editorStore.strokeWidth }
          );
          break;

        case 'circle':
          const radius = Math.sqrt(
            Math.pow(endX - startX, 2) +
            Math.pow(endY - startY, 2)
          );
          engine.addCircle(startX, startY, radius, {
            stroke: color,
            strokeWidth: editorStore.strokeWidth
          });
          break;
      }

      documentActions.markModified();
      editorActions.setStatus('Shape added');
    };

    // Helper to find text at position
    const findTextAtPosition = (x, y) => {
      const textLayer = document.getElementById('textLayer');
      if (!textLayer) return null;

      const textItems = textLayer.querySelectorAll('.text-item');
      const container = document.getElementById('pdfContainer');
      const containerRect = container?.getBoundingClientRect() || { left: 0, top: 0 };

      for (const item of textItems) {
        const rect = item.getBoundingClientRect();
        const itemX = rect.left - containerRect.left;
        const itemY = rect.top - containerRect.top;

        if (x >= itemX && x <= itemX + rect.width &&
            y >= itemY && y <= itemY + rect.height) {
          return item;
        }
      }

      return null;
    };

    // ============================================
    // Sidebar
    // ============================================
    const toggleSidebar = () => {
      sidebarCollapsed.value = !sidebarCollapsed.value;
    };

    const closePropertiesPanel = () => {
      propertiesPanelVisible.value = false;
    };

    // ============================================
    // Edit Toolbar Handlers
    // ============================================
    const updateFontFamily = (value) => {
      editorActions.setFontFamily(value);
    };

    const updateFontSize = (value) => {
      editorActions.setFontSize(value);
    };

    const updateTextColor = (value) => {
      editorActions.setTextColor(value);
    };

    const updateHighlightColor = (value) => {
      editorActions.setHighlightColor(value);
    };

    const updateOpacity = (value) => {
      editorActions.setOpacity(value / 100);
    };

    // ============================================
    // Keyboard Shortcuts
    // ============================================
    const handleKeydown = (e) => {
      // Skip if in input/textarea
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }

      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key === 'o') {
        e.preventDefault();
        openFile();
      } else if (ctrl && e.key === 's') {
        e.preventDefault();
        saveFile();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!editorStore.isEditing) {
          e.preventDefault();
          pdfEngine.deleteSelectedObjects();
        }
      } else if (e.key === 'v' && !ctrl) {
        setTool('select');
      } else if (e.key === 'e' && !ctrl) {
        setTool('edit');
      } else if (e.key === 't' && !ctrl) {
        setTool('addText');
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        zoomOut();
      }
    };

    // ============================================
    // Drag and Drop
    // ============================================
    const handleDragOver = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDrop = async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const files = e.dataTransfer.files;
      if (files.length > 0 && files[0].type === 'application/pdf') {
        const file = files[0];
        const arrayBuffer = await file.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        await pdfEngine.loadDocument(bytes, file.name);
        await pdfEngine.renderPage(1);
        propertiesPanelVisible.value = true;
      }
    };

    // ============================================
    // Initialization
    // ============================================
    onMounted(async () => {
      console.log('PDF Editor Pro - Vue.js App Mounted');

      // Wait for DOM to be ready
      await nextTick();

      // Get canvas references
      const pdfCanvas = document.getElementById('pdfCanvas');
      const fabricCanvas = document.getElementById('fabricCanvas');
      const textLayer = document.getElementById('textLayer');

      if (pdfCanvas && fabricCanvas && textLayer) {
        await pdfEngine.initialize(pdfCanvas, fabricCanvas, textLayer);
        console.log('PDF Engine initialized');
      } else {
        console.error('Canvas elements not found');
      }

      // Setup keyboard shortcuts
      document.addEventListener('keydown', handleKeydown);

      // Setup drag and drop
      document.body.addEventListener('dragover', handleDragOver);
      document.body.addEventListener('drop', handleDrop);
    });

    onUnmounted(() => {
      document.removeEventListener('keydown', handleKeydown);
      document.body.removeEventListener('dragover', handleDragOver);
      document.body.removeEventListener('drop', handleDrop);
    });

    return {
      // State
      documentLoaded,
      fileName,
      currentPage,
      totalPages,
      zoomLevel,
      fileSize,
      isModified,
      currentTool,
      showEditToolbar,
      statusText,
      sidebarCollapsed,
      propertiesPanelVisible,
      fontFamily,
      fontSize,
      textColor,
      highlightColor,
      opacity,

      // Engine
      engine: pdfEngine.engine,

      // File operations
      openFile,
      saveFile,
      saveFileAs,

      // Tool operations
      setTool,

      // Navigation
      goToPage,
      prevPage,
      nextPage,

      // Zoom
      zoomIn,
      zoomOut,
      fitPage,

      // Page operations
      rotateLeft,
      rotateRight,
      deletePage,

      // Canvas handlers
      handleCanvasClick,
      handleDrawingEnd,

      // Sidebar
      toggleSidebar,
      closePropertiesPanel,

      // Edit toolbar
      updateFontFamily,
      updateFontSize,
      updateTextColor,
      updateHighlightColor,
      updateOpacity
    };
  },

  template: `
    <div class="app-container">
      <!-- Title Bar -->
      <div class="title-bar">
        <div class="title-bar-drag">
          <span class="app-title">PDF Editor Pro</span>
          <span class="file-name">{{ fileName || 'No file open' }}{{ isModified ? ' *' : '' }}</span>
        </div>
      </div>

      <!-- Main Toolbar -->
      <main-toolbar
        :current-tool="currentTool"
        :document-loaded="documentLoaded"
        :can-save="documentLoaded"
        :zoom-level="zoomLevel"
        @open="openFile"
        @save="saveFile"
        @save-as="saveFileAs"
        @tool-selected="setTool"
        @zoom-in="zoomIn"
        @zoom-out="zoomOut"
        @fit-page="fitPage"
        @rotate-left="rotateLeft"
        @rotate-right="rotateRight"
        @delete-page="deletePage"
      />

      <!-- Edit Toolbar -->
      <edit-toolbar
        :visible="showEditToolbar"
        :font-family="fontFamily"
        :font-size="fontSize"
        :text-color="textColor"
        :highlight-color="highlightColor"
        :opacity="opacity"
        @update:font-family="updateFontFamily"
        @update:font-size="updateFontSize"
        @update:text-color="updateTextColor"
        @update:highlight-color="updateHighlightColor"
        @update:opacity="updateOpacity"
      />

      <!-- Main Content -->
      <div class="main-content">
        <!-- Sidebar -->
        <sidebar
          :total-pages="totalPages"
          :current-page="currentPage"
          :collapsed="sidebarCollapsed"
          @page-select="goToPage"
          @toggle="toggleSidebar"
        />

        <!-- Viewer Container -->
        <div class="viewer-container">
          <div class="viewer">
            <!-- Welcome Screen -->
            <div v-if="!documentLoaded" class="welcome-screen">
              <div class="welcome-icon">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/>
                </svg>
              </div>
              <h2>Welcome to PDF Editor Pro</h2>
              <p>Open a PDF file to start editing</p>
              <button class="primary-btn" @click="openFile">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 20H5V4h9l5 5v11z"/>
                </svg>
                Open PDF File
              </button>
            </div>

            <!-- PDF Viewer - Always render so canvas elements exist for initialization -->
            <PDFViewer
              :class="{ 'hidden-viewer': !documentLoaded }"
              :engine="engine"
              @canvas-click="handleCanvasClick"
              @drawing-end="handleDrawingEnd"
            />
          </div>
        </div>

        <!-- Properties Panel -->
        <properties-panel
          :visible="propertiesPanelVisible && documentLoaded"
          :total-pages="totalPages"
          :file-size="fileSize"
          @close="closePropertiesPanel"
        />
      </div>

      <!-- Status Bar -->
      <status-bar
        :status-text="statusText"
        :current-page="currentPage"
        :total-pages="totalPages"
        @prev-page="prevPage"
        @next-page="nextPage"
        @page-input="goToPage"
      />
    </div>
  `
};

// ============================================
// Create and Mount Vue Application
// ============================================
console.log('Creating Vue application...');

const app = createApp(App);

// Register components globally to ensure proper resolution
app.component('MainToolbar', window.MainToolbar);
app.component('EditToolbar', window.EditToolbar);
app.component('PDFViewer', window.PDFViewer);
app.component('Sidebar', window.Sidebar);
app.component('PropertiesPanel', window.PropertiesPanel);
app.component('StatusBar', window.StatusBar);
app.component('InlineEditor', window.InlineEditor);

// Mount when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    app.mount('#app');
    console.log('Vue application mounted');
  });
} else {
  app.mount('#app');
  console.log('Vue application mounted');
}
