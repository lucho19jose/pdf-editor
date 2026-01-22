// ============================================
// Document Store - Reactive state for PDF document
// ============================================

const documentStore = Vue.reactive({
  loaded: false,
  fileName: null,
  filePath: null,
  totalPages: 0,
  currentPage: 1,
  scale: 1.5,
  isModified: false,
  pdfBytes: null,
  pageRotations: new Map(),
  fileSize: 0
});

const documentActions = {
  setDocument(fileName, totalPages, bytes) {
    documentStore.loaded = true;
    documentStore.fileName = fileName;
    documentStore.totalPages = totalPages;
    documentStore.pdfBytes = bytes;
    documentStore.isModified = false;
    documentStore.currentPage = 1;
    documentStore.fileSize = bytes ? bytes.length : 0;
    documentStore.pageRotations = new Map();
  },

  setPage(page) {
    const newPage = Math.max(1, Math.min(page, documentStore.totalPages));
    if (newPage !== documentStore.currentPage) {
      documentStore.currentPage = newPage;
    }
  },

  setScale(scale) {
    documentStore.scale = Math.max(0.5, Math.min(4, scale));
  },

  markModified() {
    documentStore.isModified = true;
  },

  markSaved() {
    documentStore.isModified = false;
  },

  setPageRotation(pageNum, rotation) {
    documentStore.pageRotations.set(pageNum, rotation);
    documentStore.isModified = true;
  },

  getPageRotation(pageNum) {
    return documentStore.pageRotations.get(pageNum) || 0;
  },

  reset() {
    documentStore.loaded = false;
    documentStore.fileName = null;
    documentStore.filePath = null;
    documentStore.totalPages = 0;
    documentStore.currentPage = 1;
    documentStore.scale = 1.5;
    documentStore.isModified = false;
    documentStore.pdfBytes = null;
    documentStore.pageRotations = new Map();
    documentStore.fileSize = 0;
  },

  getFileSizeFormatted() {
    const sizeKB = Math.round(documentStore.fileSize / 1024);
    if (sizeKB < 1024) {
      return `${sizeKB} KB`;
    }
    return `${(sizeKB / 1024).toFixed(2)} MB`;
  }
};

// Export to window for global access
window.documentStore = documentStore;
window.documentActions = documentActions;
