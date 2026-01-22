// ============================================
// useTextEditing Composable - Text editing logic for Vue
// ============================================

function useTextEditing(engineRef) {
  const { computed, ref, watch } = Vue;

  // Computed properties from editor store
  const isEditing = computed(() => editorStore.isEditing);
  const editingType = computed(() => editorStore.activeEditorType);
  const editingPosition = computed(() => editorStore.editingPosition);
  const editingText = computed(() => editorStore.editingText);

  // Start inline text editing
  const startInlineEdit = (element, viewport) => {
    if (!engineRef.value) return;

    // Cleanup any existing editing state
    editorActions.cleanupEditing();
    engineRef.value.cleanupActiveEditing?.();

    const rect = element.getBoundingClientRect();
    const containerRect = element.closest('.pdf-container')?.getBoundingClientRect() || { left: 0, top: 0 };

    const x = parseFloat(element.dataset.x);
    const y = parseFloat(element.dataset.y);
    const fontSize = parseFloat(element.dataset.fontSize) || 12;
    const itemIndex = parseInt(element.dataset.itemIndex, 10);

    editorActions.startEditing('inline', {
      text: element.textContent || '',
      position: {
        x: Number.isFinite(x) ? x : (rect.left - containerRect.left),
        y: Number.isFinite(y) ? y : (rect.top - containerRect.top),
        width: rect.width,
        height: rect.height,
        fontSize: fontSize,
        itemIndex: itemIndex
      },
      element: element,
      viewport: viewport
    });
  };

  // Start block text editing (multi-line paragraph)
  const startBlockEdit = (block, viewport) => {
    if (!engineRef.value || !block) return;

    // Cleanup any existing editing state
    editorActions.cleanupEditing();
    engineRef.value.cleanupActiveEditing?.();

    editorActions.startEditing('block', {
      text: block.text || '',
      position: {
        x: block.x,
        y: block.y,
        width: block.width,
        height: block.height,
        fontSize: block.fontSize || 12,
        itemIndices: block.itemIndices ? [...block.itemIndices] : []
      },
      block: block,
      viewport: viewport
    });
  };

  // Commit the edit (apply changes to PDF)
  const commitEdit = (newText) => {
    if (!engineRef.value || !editorStore.isEditing) return;

    const editData = editorActions.finishEditing();
    const { type, position, element, block, viewport } = editData;

    if (!newText || newText.trim() === '') {
      // Empty text - cancel without changes
      return;
    }

    if (type === 'inline' && element) {
      // Inline text replacement
      engineRef.value.replaceTextInPDF(
        element,
        editData.text,
        newText,
        viewport
      );
    } else if (type === 'block' && block) {
      // Block text replacement - need to handle via PDFEngine
      applyBlockReplacement(block, newText, viewport);
    }

    documentActions.markModified();
    editorActions.setStatus('Text edited');
  };

  // Apply block replacement
  const applyBlockReplacement = (block, newText, viewport) => {
    const engine = engineRef.value;
    if (!engine) return;

    const currentPage = documentStore.currentPage;
    const pageMods = engine.modifications.get(currentPage) || [];

    // Record the modification
    pageMods.push({
      x: block.x,
      y: block.y,
      width: block.width,
      height: block.height,
      oldText: block.text,
      newText: newText,
      itemIndices: [...block.itemIndices]
    });
    engine.modifications.set(currentPage, pageMods);

    // Hide original text items
    const textItems = engine.textObjects.get(currentPage) || [];
    block.itemIndices.forEach(idx => {
      const item = textItems.find(ti => ti.index === idx);
      if (item && item.element) {
        item.element.textContent = '';
        item.element.style.cssText = 'visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; display: none !important;';
        item.element.classList.add('replaced');
      }
    });

    // Create Fabric cover and text
    const fabricCanvas = engine.getFabricCanvas();
    if (fabricCanvas) {
      // Create white cover to hide PDF canvas text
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
      fabricCanvas.add(coverRect);
      fabricCanvas.sendObjectToBack(coverRect);

      // Create replacement text
      const textbox = new fabric.Textbox(newText, {
        left: block.x,
        top: block.y,
        fontSize: Math.max(block.fontSize, 10),
        fontFamily: editorStore.fontFamily || 'Helvetica',
        fill: editorStore.textColor || '#000000',
        width: Math.max(block.width + 50, 200),
        selectable: true,
        editable: true,
        hasControls: true
      });
      textbox.customType = 'replacement-text';
      textbox.originalText = block.text;
      textbox.itemIndices = [...block.itemIndices];

      fabricCanvas.add(textbox);
      fabricCanvas.renderAll();

      // Save annotations
      engine.saveCurrentPageAnnotations();
    }
  };

  // Cancel the edit (discard changes)
  const cancelEdit = () => {
    editorActions.cleanupEditing();

    // Also cleanup any temporary DOM elements
    if (engineRef.value?.cleanupActiveEditing) {
      engineRef.value.cleanupActiveEditing();
    }
  };

  // Update the editing text (for two-way binding)
  const updateText = (newText) => {
    editorActions.updateEditingText(newText);
  };

  // Check if a specific text item is being edited
  const isItemBeingEdited = (itemIndex) => {
    if (!editorStore.isEditing || !editorStore.editingPosition) return false;

    const pos = editorStore.editingPosition;

    if (editorStore.activeEditorType === 'inline') {
      return pos.itemIndex === itemIndex;
    } else if (editorStore.activeEditorType === 'block') {
      return pos.itemIndices && pos.itemIndices.includes(itemIndex);
    }

    return false;
  };

  // Get computed style for inline editor
  const getEditorStyle = computed(() => {
    if (!editorStore.editingPosition) return {};

    const pos = editorStore.editingPosition;
    return {
      left: `${pos.x}px`,
      top: `${pos.y}px`,
      width: `${Math.max(pos.width + 50, 150)}px`,
      minHeight: `${Math.max(pos.height, 20)}px`,
      fontSize: `${pos.fontSize || 12}px`,
      fontFamily: editorStore.fontFamily || 'Helvetica',
      color: editorStore.textColor || '#000000'
    };
  });

  return {
    // State
    isEditing,
    editingType,
    editingPosition,
    editingText,
    getEditorStyle,

    // Actions
    startInlineEdit,
    startBlockEdit,
    commitEdit,
    cancelEdit,
    updateText,

    // Utilities
    isItemBeingEdited
  };
}

// Export to window
window.useTextEditing = useTextEditing;
