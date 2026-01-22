// ============================================
// ToolButton Component - Reusable toolbar button
// ============================================

const ToolButton = {
  name: 'ToolButton',
  props: {
    tool: {
      type: String,
      required: true
    },
    icon: {
      type: String,
      default: ''
    },
    label: {
      type: String,
      required: true
    },
    active: {
      type: Boolean,
      default: false
    },
    disabled: {
      type: Boolean,
      default: false
    },
    title: {
      type: String,
      default: ''
    },
    small: {
      type: Boolean,
      default: false
    }
  },
  emits: ['click'],
  template: `
    <button
      class="toolbar-btn tool-btn"
      :class="{ active: active, small: small }"
      :disabled="disabled"
      :title="title || label"
      @click="$emit('click', tool)"
    >
      <span v-if="icon" v-html="icon"></span>
      <span v-if="!small">{{ label }}</span>
    </button>
  `
};

// Export to window
window.ToolButton = ToolButton;
