// ============================================
// PDFViewer Component - Main PDF viewing and editing area
// ============================================

const PDFViewer = {
  name: 'PDFViewer',
  components: {
    InlineEditor: window.InlineEditor
  },
  props: {
    engine: {
      type: Object,
      default: null
    }
  },
  emits: ['text-click', 'canvas-click', 'drawing-start', 'drawing-end'],

  setup(props, { emit }) {
    const { ref, computed, onMounted, onUnmounted, watch, nextTick } = Vue;

    // Template refs
    const containerRef = ref(null);

    // Current viewport (for text editing positioning)
    const currentViewport = ref(null);

    // Computed state from stores
    const currentTool = computed(() => editorStore.currentTool);
    const isEditMode = computed(() => editorStore.currentTool === 'edit');
    const isEditing = computed(() => editorStore.isEditing);
    const editingPosition = computed(() => editorStore.editingPosition);
    const editingText = computed(() => editorStore.editingText);
    const editingType = computed(() => editorStore.activeEditorType);
    const fontFamily = computed(() => editorStore.fontFamily);
    const textColor = computed(() => editorStore.textColor);

    // Drawing tools
    const drawingTools = ['line', 'rectangle', 'circle'];
    const isDrawingTool = computed(() => drawingTools.includes(currentTool.value));

    // Computed class for container
    const containerClass = computed(() => ({
      'edit-mode': isEditMode.value,
      'drawing': isDrawingTool.value
    }));

    // Handle click on text layer items
    const handleTextClick = (event) => {
      // Only handle in edit mode
      if (!isEditMode.value) return;

      const target = event.target;
      if (!target.classList.contains('text-item')) return;

      // Don't handle if already replaced
      if (target.classList.contains('replaced')) return;

      event.stopPropagation();
      event.preventDefault();

      const engine = props.engine;
      if (!engine) return;

      const itemIndex = parseInt(target.dataset.itemIndex, 10);
      const currentPage = documentStore.currentPage;

      // Check if this item belongs to a block
      startInlineEdit(target);
    };

    // Start inline text editing
    const startInlineEdit = (element) => {
      const engine = props.engine;
      if (!engine) return;

      // Cleanup any existing editing
      editorActions.cleanupEditing();
      engine.cleanupActiveEditing?.();

      const rect = element.getBoundingClientRect();
      const containerRect = containerRef.value?.getBoundingClientRect() || { left: 0, top: 0 };
      // Editor should use rendered DOM position for accurate cursor placement
      const editorX = rect.left - containerRect.left;
      const editorY = rect.top - containerRect.top;
      const fontSize = parseFloat(element.dataset.fontSize) || 12;
      const itemIndex = parseInt(element.dataset.itemIndex, 10);

      const coverPadding = 1;

      // Create Fabric editing cover to hide PDF canvas text
      const fabricCanvas = engine.getFabricCanvas();
      if (fabricCanvas) {
        const editingCover = new fabric.Rect({
          left: editorX - coverPadding,
          top: editorY - coverPadding,
          width: rect.width + coverPadding * 2,
          height: rect.height + coverPadding * 2,
          fill: 'white',
          stroke: 'white',
          strokeWidth: 0,
          selectable: false,
          evented: false
        });
        editingCover.customType = 'editing-cover';
        editingCover.targetItemIndex = itemIndex;
        fabricCanvas.add(editingCover);
        fabricCanvas.sendObjectToBack(editingCover);
        fabricCanvas.renderAll();
      }

      editorActions.startEditing('inline', {
        text: element.textContent || '',
        position: {
          x: editorX,
          y: editorY,
          width: rect.width,
          height: rect.height,
          fontSize: fontSize,
          fontFamily: element.style.fontFamily || editorStore.fontFamily || 'Helvetica',
          itemIndex: itemIndex
        },
        element: element,
        viewport: currentViewport.value
      });
    };

    // Start block text editing (disabled for now)

    // Commit text edit
    const commitEdit = (newText) => {
      const engine = props.engine;
      if (!engine || !editorStore.isEditing) return;

      const editType = editorStore.activeEditorType;
      const pos = editorStore.editingPosition;
      const element = editorStore.editingElement;
      const block = editorStore.editingBlock;
      const oldText = editorStore.editingText;

      // Finish editing in store
      editorActions.finishEditing();

      if (!newText || newText.trim() === '') {
        // Empty text - just cleanup
        cleanupEditingCovers();
        return;
      }

      if (editType === 'inline' && element) {
        // Commit inline edit
        engine.replaceTextInPDF(element, oldText, newText, currentViewport.value);
      }

      // Cleanup editing covers
      cleanupEditingCovers();

      documentActions.markModified();
      editorActions.setStatus('Text edited');
    };

    // Cancel text edit
    const cancelEdit = () => {
      cleanupEditingCovers();
      editorActions.cleanupEditing();
    };

    const getBlockBounds = (block, containerRect) => null;

    // Cleanup editing covers from Fabric canvas
    const cleanupEditingCovers = () => {
      const engine = props.engine;
      if (!engine) return;

      const fabricCanvas = engine.getFabricCanvas();
      if (fabricCanvas) {
        const editingCovers = fabricCanvas.getObjects().filter(
          obj => obj.customType === 'editing-cover'
        );
        editingCovers.forEach(cover => fabricCanvas.remove(cover));
        fabricCanvas.renderAll();
      }
    };

    // Handle canvas click for other tools
    const handleCanvasClick = (event) => {
      if (isEditMode.value) return; // Handled by text click

      const rect = containerRef.value?.getBoundingClientRect();
      if (!rect) return;

      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      emit('canvas-click', { x, y, tool: currentTool.value });
    };

    // Handle drawing mouse events
    const handleMouseDown = (event) => {
      if (!isDrawingTool.value) return;

      const rect = containerRef.value?.getBoundingClientRect();
      if (!rect) return;

      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      editorActions.startDrawing(x, y);
      emit('drawing-start', { x, y, tool: currentTool.value });
    };

    const handleMouseUp = (event) => {
      if (!editorStore.isDrawing) return;

      const rect = containerRef.value?.getBoundingClientRect();
      if (!rect) return;

      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      editorActions.finishDrawing();
      emit('drawing-end', {
        startX: editorStore.drawStartX,
        startY: editorStore.drawStartY,
        endX: x,
        endY: y,
        tool: currentTool.value
      });
    };

    // Setup text layer click handler
    const setupTextLayerHandler = () => {
      const textLayer = document.getElementById('textLayer');
      if (textLayer) {
        textLayer.addEventListener('click', handleTextClick);
      }
    };

    // Watch for tool changes to update Fabric canvas
    watch(currentTool, (newTool) => {
      const engine = props.engine;
      if (!engine) return;

      const fabricCanvas = engine.getFabricCanvas();
      if (!fabricCanvas) return;

      // Cleanup any editing when leaving edit mode
      if (newTool !== 'edit') {
        engine.cleanupActiveEditing?.();
        cleanupEditingCovers();
      }

      // Update Fabric canvas interaction mode
      if (newTool === 'edit') {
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
        fabricCanvas.selection = newTool === 'select';
        fabricCanvas.forEachObject(obj => {
          // Don't make covers selectable
          if (obj.customType === 'text-cover' || obj.customType === 'editing-cover') {
            obj.selectable = false;
            obj.evented = false;
          } else {
            obj.selectable = newTool === 'select';
            obj.evented = newTool === 'select';
          }
        });
      }

      fabricCanvas.renderAll();
    });

    onMounted(() => {
      nextTick(() => {
        setupTextLayerHandler();
      });
    });

    onUnmounted(() => {
      const textLayer = document.getElementById('textLayer');
      if (textLayer) {
        textLayer.removeEventListener('click', handleTextClick);
      }
    });

    return {
      containerRef,
      containerClass,
      isEditing,
      editingPosition,
      editingText,
      editingType,
      fontFamily,
      textColor,
      commitEdit,
      cancelEdit,
      handleCanvasClick,
      handleMouseDown,
      handleMouseUp
    };
  },

  template: `
    <div
      ref="containerRef"
      class="pdf-container"
      :class="containerClass"
      @click="handleCanvasClick"
      @mousedown="handleMouseDown"
      @mouseup="handleMouseUp"
    >
      <canvas id="pdfCanvas"></canvas>
      <div class="text-layer" id="textLayer" :class="{ editing: isEditing }"></div>
      <div class="annotation-layer" id="annotationLayer"></div>
      <canvas id="fabricCanvas"></canvas>

      <!-- Inline Editor -->
      <inline-editor
        v-if="isEditing && editingPosition"
        :position="editingPosition"
        :text="editingText"
        :type="editingType"
        :font-family="fontFamily"
        :text-color="textColor"
        @commit="commitEdit"
        @cancel="cancelEdit"
      />
    </div>
  `
};

// Export to window
window.PDFViewer = PDFViewer;
