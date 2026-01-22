// ============================================
// Editor Store - Reactive state for editing tools and operations
// ============================================

const editorStore = Vue.reactive({
  // Current tool
  currentTool: 'select',

  // Editing state
  isEditing: false,
  activeEditor: null,
  activeEditorType: null, // 'inline' | 'block' | null
  selectedObjects: [],

  // Text editing state
  editingText: null,
  editingPosition: null,
  editingElement: null,
  editingBlock: null,
  editingViewport: null,

  // Drawing state
  isDrawing: false,
  drawStartX: 0,
  drawStartY: 0,
  tempShape: null,

  // Toolbar options
  fontFamily: 'Helvetica',
  fontSize: 12,
  textColor: '#000000',
  highlightColor: '#ffff00',
  strokeColor: '#ff0000',
  strokeWidth: 2,
  opacity: 1,

  // UI state
  showEditToolbar: false,
  statusMessage: 'Ready'
});

const editorActions = {
  setTool(tool) {
    // Cleanup previous editing state if leaving edit mode
    if (editorStore.currentTool === 'edit' && tool !== 'edit') {
      this.cleanupEditing();
    }

    editorStore.currentTool = tool;

    // Show/hide edit toolbar based on tool
    const toolsWithToolbar = ['edit', 'addText', 'highlight', 'underline', 'strikeout'];
    editorStore.showEditToolbar = toolsWithToolbar.includes(tool);

    this.setStatus(`Tool: ${tool}`);
  },

  startEditing(type, data) {
    editorStore.isEditing = true;
    editorStore.activeEditorType = type;
    editorStore.editingText = data.text;
    editorStore.editingPosition = data.position;
    editorStore.editingElement = data.element || null;
    editorStore.editingBlock = data.block || null;
    editorStore.editingViewport = data.viewport || null;
  },

  updateEditingText(newText) {
    editorStore.editingText = newText;
  },

  finishEditing() {
    const result = {
      type: editorStore.activeEditorType,
      text: editorStore.editingText,
      position: editorStore.editingPosition,
      element: editorStore.editingElement,
      block: editorStore.editingBlock,
      viewport: editorStore.editingViewport
    };

    this.cleanupEditing();
    return result;
  },

  cleanupEditing() {
    editorStore.isEditing = false;
    editorStore.activeEditor = null;
    editorStore.activeEditorType = null;
    editorStore.editingText = null;
    editorStore.editingPosition = null;
    editorStore.editingElement = null;
    editorStore.editingBlock = null;
    editorStore.editingViewport = null;
  },

  cancelEditing() {
    this.cleanupEditing();
  },

  // Drawing operations
  startDrawing(x, y) {
    editorStore.isDrawing = true;
    editorStore.drawStartX = x;
    editorStore.drawStartY = y;
  },

  finishDrawing() {
    editorStore.isDrawing = false;
    editorStore.tempShape = null;
  },

  cancelDrawing() {
    editorStore.isDrawing = false;
    editorStore.drawStartX = 0;
    editorStore.drawStartY = 0;
    editorStore.tempShape = null;
  },

  // Selection
  setSelectedObjects(objects) {
    editorStore.selectedObjects = objects || [];
  },

  clearSelection() {
    editorStore.selectedObjects = [];
  },

  // Toolbar options
  setFontFamily(family) {
    editorStore.fontFamily = family;
  },

  setFontSize(size) {
    editorStore.fontSize = Math.max(6, Math.min(72, size));
  },

  setTextColor(color) {
    editorStore.textColor = color;
  },

  setHighlightColor(color) {
    editorStore.highlightColor = color;
  },

  setStrokeColor(color) {
    editorStore.strokeColor = color;
  },

  setStrokeWidth(width) {
    editorStore.strokeWidth = Math.max(1, Math.min(20, width));
  },

  setOpacity(opacity) {
    editorStore.opacity = Math.max(0, Math.min(1, opacity));
  },

  // Status
  setStatus(message) {
    editorStore.statusMessage = message;
    console.log('Status:', message);
  }
};

// Export to window for global access
window.editorStore = editorStore;
window.editorActions = editorActions;
