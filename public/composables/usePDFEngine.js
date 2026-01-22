// ============================================
// usePDFEngine Composable - Vue wrapper for PDFEngine
// ============================================

function usePDFEngine() {
  const { ref, shallowRef, computed, onUnmounted } = Vue;

  // Use shallowRef for engine to prevent Vue from deeply proxying
  // PDF.js documents with private class members (#field) that break when proxied
  const engine = shallowRef(null);
  const isInitialized = ref(false);
  const isLoading = ref(false);
  const error = ref(null);

  // Initialize the PDF Engine
  const initialize = async (pdfCanvas, fabricCanvas, textLayer) => {
    try {
      isLoading.value = true;
      error.value = null;

      engine.value = new PDFEngine();
      await engine.value.initialize(pdfCanvas, fabricCanvas, textLayer);

      // Setup engine callbacks
      engine.value.onStateChange = (event, data) => {
        handleEngineStateChange(event, data);
      };

      engine.value.onError = (message, err) => {
        console.error('PDFEngine error:', message, err);
        error.value = message;
        editorActions.setStatus(`Error: ${message}`);
      };

      engine.value.onProgress = (progress) => {
        if (progress && progress.percent !== undefined) {
          editorActions.setStatus(`Processing... ${Math.round(progress.percent)}%`);
        }
      };

      isInitialized.value = true;
      editorActions.setStatus('Ready - Open a PDF to start editing');
      console.log('PDF Engine initialized via composable');

      return engine.value;
    } catch (err) {
      error.value = err.message;
      console.error('Failed to initialize PDF Engine:', err);
      throw err;
    } finally {
      isLoading.value = false;
    }
  };

  // Handle engine state changes
  const handleEngineStateChange = (event, data) => {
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
      case 'text-replaced':
        documentActions.markModified();
        break;
      case 'annotations-applied':
        console.log('Annotations applied to PDF');
        break;
    }
  };

  // Load a PDF document
  const loadDocument = async (bytes, fileName) => {
    if (!engine.value) {
      throw new Error('Engine not initialized');
    }

    try {
      isLoading.value = true;
      editorActions.setStatus('Loading PDF...');

      const result = await engine.value.loadDocument(bytes);

      if (result.success) {
        documentActions.setDocument(fileName, result.totalPages, bytes);
        editorActions.setStatus('PDF loaded successfully');
        return result;
      } else {
        error.value = result.error;
        editorActions.setStatus(`Error loading PDF: ${result.error}`);
        return result;
      }
    } catch (err) {
      error.value = err.message;
      editorActions.setStatus(`Error loading PDF: ${err.message}`);
      throw err;
    } finally {
      isLoading.value = false;
    }
  };

  // Render a specific page
  const renderPage = async (pageNum) => {
    if (!engine.value) return;

    try {
      // Save current page annotations before switching
      engine.value.saveCurrentPageAnnotations();

      // Render the new page
      const result = await engine.value.renderPage(pageNum);

      // Update document store
      documentActions.setPage(pageNum);

      return result;
    } catch (err) {
      error.value = err.message;
      console.error('Error rendering page:', err);
      throw err;
    }
  };

  // Save the document
  const save = async () => {
    if (!engine.value) {
      return { success: false, error: 'Engine not initialized' };
    }

    try {
      isLoading.value = true;
      editorActions.setStatus('Saving PDF...');

      const result = await engine.value.save();

      if (result.success) {
        documentActions.markSaved();
        editorActions.setStatus('PDF saved successfully');
      } else {
        editorActions.setStatus(`Error saving: ${result.error}`);
      }

      return result;
    } catch (err) {
      error.value = err.message;
      editorActions.setStatus(`Error saving PDF: ${err.message}`);
      return { success: false, error: err.message };
    } finally {
      isLoading.value = false;
    }
  };

  // Zoom operations
  const setScale = (scale) => {
    if (!engine.value) return;
    const newScale = engine.value.setScale(scale);
    documentActions.setScale(newScale);
    return newScale;
  };

  // Page navigation
  const goToPage = async (pageNum) => {
    const totalPages = documentStore.totalPages;
    if (pageNum < 1 || pageNum > totalPages) return;
    await renderPage(pageNum);
  };

  const nextPage = async () => {
    const current = documentStore.currentPage;
    if (current < documentStore.totalPages) {
      await goToPage(current + 1);
    }
  };

  const prevPage = async () => {
    const current = documentStore.currentPage;
    if (current > 1) {
      await goToPage(current - 1);
    }
  };

  // Rotation
  const rotatePage = async (direction) => {
    if (!engine.value) return;

    const currentPage = documentStore.currentPage;
    const angle = direction === 'right' ? 90 : -90;

    if (engine.value.rotatePage) {
      const result = await engine.value.rotatePage(currentPage, angle);
      if (result && result.success) {
        documentActions.markModified();
        await renderPage(currentPage);
      }
    }
  };

  // Get Fabric canvas for external use
  const getFabricCanvas = () => {
    return engine.value?.getFabricCanvas();
  };

  // Get text blocks for a page
  const getTextBlocks = (pageNum) => {
    return engine.value?.textBlocks.get(pageNum) || [];
  };

  // Get block for item index
  const getBlockForItemIndex = (pageNum, itemIndex) => {
    return engine.value?.getBlockForItemIndex(pageNum, itemIndex);
  };

  // Cleanup active editing state
  const cleanupActiveEditing = () => {
    if (engine.value && engine.value.cleanupActiveEditing) {
      engine.value.cleanupActiveEditing();
    }
  };

  // Annotation operations
  const addTextBox = (options) => {
    if (!engine.value) return;
    const textbox = engine.value.addTextBox(options);
    documentActions.markModified();
    return textbox;
  };

  const addHighlight = (x, y, width, height, color, opacity) => {
    if (!engine.value) return;
    const highlight = engine.value.addHighlight(x, y, width, height, color, opacity);
    documentActions.markModified();
    return highlight;
  };

  const addRectangle = (x, y, width, height, options) => {
    if (!engine.value) return;
    const rect = engine.value.addRectangle(x, y, width, height, options);
    documentActions.markModified();
    return rect;
  };

  const addLine = (x1, y1, x2, y2, options) => {
    if (!engine.value) return;
    const line = engine.value.addLine(x1, y1, x2, y2, options);
    documentActions.markModified();
    return line;
  };

  const addCircle = (x, y, radius, options) => {
    if (!engine.value) return;
    const circle = engine.value.addCircle(x, y, radius, options);
    documentActions.markModified();
    return circle;
  };

  const deleteSelectedObjects = () => {
    if (!engine.value) return;
    engine.value.deleteSelectedObjects();
    documentActions.markModified();
  };

  // Cleanup on unmount
  onUnmounted(() => {
    if (engine.value) {
      engine.value.destroy();
      engine.value = null;
    }
  });

  return {
    // State
    engine,
    isInitialized,
    isLoading,
    error,

    // Initialization
    initialize,

    // Document operations
    loadDocument,
    save,

    // Page operations
    renderPage,
    goToPage,
    nextPage,
    prevPage,
    rotatePage,

    // Zoom
    setScale,

    // Canvas access
    getFabricCanvas,

    // Text operations
    getTextBlocks,
    getBlockForItemIndex,
    cleanupActiveEditing,

    // Annotation operations
    addTextBox,
    addHighlight,
    addRectangle,
    addLine,
    addCircle,
    deleteSelectedObjects
  };
}

// Export to window
window.usePDFEngine = usePDFEngine;
