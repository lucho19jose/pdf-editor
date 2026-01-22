// ============================================
// InlineEditor Component - In-place text editing
// ============================================

const InlineEditor = {
  name: 'InlineEditor',
  props: {
    position: {
      type: Object,
      required: true
    },
    text: {
      type: String,
      default: ''
    },
    type: {
      type: String,
      default: 'inline' // 'inline' or 'block'
    },
    fontFamily: {
      type: String,
      default: 'Helvetica'
    },
    textColor: {
      type: String,
      default: '#000000'
    }
  },
  emits: ['commit', 'cancel', 'update:text'],

  setup(props, { emit }) {
      const { ref, computed, onMounted, nextTick, watch } = Vue;

    const editorRef = ref(null);
    const localText = ref(props.text);
    const isFocused = ref(false);

    // Compute editor style based on position
    const editorStyle = computed(() => {
      if (!props.position) return {};

      const pos = props.position;
      const isBlock = props.type === 'block';

      return {
        position: 'absolute',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: `${Math.max(pos.width || 1, 1)}px`,
        minHeight: `${Math.max(pos.height || 1, 1)}px`,
        fontSize: `${pos.fontSize || 12}px`,
        fontFamily: props.fontFamily,
        color: props.textColor,
        lineHeight: isBlock ? '1.2' : '1',
        whiteSpace: isBlock ? 'pre-wrap' : 'pre',
        zIndex: 10000
      };
    });

    // Compute class based on type
    const editorClass = computed(() => {
      return props.type === 'block' ? 'text-block-editor' : 'inline-text-editor';
    });

    // Handle keyboard events
    const handleKeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        commitEdit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEdit();
      }
    };

    // Handle blur (clicking away)
    const handleBlur = (e) => {
      // Small delay to check if we're clicking on another editor element
      setTimeout(() => {
        if (!isFocused.value) return;
        commitEdit();
      }, 100);
    };

    // Handle input changes
    const handleInput = (e) => {
      localText.value = e.target.innerText || e.target.textContent || '';
      emit('update:text', localText.value);
    };

    // Commit the edit
    const commitEdit = () => {
      isFocused.value = false;
      const trimmedText = localText.value.trim();
      if (trimmedText !== '' && trimmedText !== props.text) {
        emit('commit', trimmedText);
      } else if (trimmedText === '') {
        // Empty text - cancel instead
        emit('cancel');
      } else {
        // No changes
        emit('cancel');
      }
    };

    // Cancel the edit
    const cancelEdit = () => {
      isFocused.value = false;
      emit('cancel');
    };

    // Watch for text prop changes
    watch(() => props.text, (newText) => {
      if (newText !== localText.value) {
        localText.value = newText;
      }
    });

    // Focus and select on mount
    onMounted(async () => {
      await nextTick();

      if (editorRef.value) {
        isFocused.value = true;
        editorRef.value.focus();

        // Select all text
        const range = document.createRange();
        range.selectNodeContents(editorRef.value);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });

    return {
      editorRef,
      localText,
      editorStyle,
      editorClass,
      handleKeydown,
      handleBlur,
      handleInput,
      commitEdit,
      cancelEdit
    };
  },

  template: `
    <div
      ref="editorRef"
      :class="editorClass"
      :style="editorStyle"
      contenteditable="true"
      spellcheck="false"
      @keydown="handleKeydown"
      @blur="handleBlur"
      @input="handleInput"
    >{{ localText }}</div>
  `
};

// Export to window
window.InlineEditor = InlineEditor;
