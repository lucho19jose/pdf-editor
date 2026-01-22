// ============================================
// EditToolbar Component - Text and annotation formatting options
// ============================================

const EditToolbar = {
  name: 'EditToolbar',
  props: {
    visible: {
      type: Boolean,
      default: false
    },
    fontFamily: {
      type: String,
      default: 'Helvetica'
    },
    fontSize: {
      type: Number,
      default: 12
    },
    textColor: {
      type: String,
      default: '#000000'
    },
    highlightColor: {
      type: String,
      default: '#ffff00'
    },
    opacity: {
      type: Number,
      default: 100
    }
  },
  emits: [
    'update:fontFamily',
    'update:fontSize',
    'update:textColor',
    'update:highlightColor',
    'update:opacity',
    'bold',
    'italic',
    'underline',
    'apply',
    'cancel'
  ],

  setup(props, { emit }) {
    const { computed } = Vue;

    const fontFamilies = [
      { value: 'Helvetica', label: 'Helvetica' },
      { value: 'Times-Roman', label: 'Times Roman' },
      { value: 'Courier', label: 'Courier' },
      { value: 'Arial', label: 'Arial' },
      { value: 'TimesNewRoman', label: 'Times New Roman' },
      { value: 'Georgia', label: 'Georgia' },
      { value: 'Verdana', label: 'Verdana' }
    ];

    const localFontFamily = computed({
      get: () => props.fontFamily,
      set: (val) => emit('update:fontFamily', val)
    });

    const localFontSize = computed({
      get: () => props.fontSize,
      set: (val) => emit('update:fontSize', parseInt(val) || 12)
    });

    const localTextColor = computed({
      get: () => props.textColor,
      set: (val) => emit('update:textColor', val)
    });

    const localHighlightColor = computed({
      get: () => props.highlightColor,
      set: (val) => emit('update:highlightColor', val)
    });

    const localOpacity = computed({
      get: () => props.opacity,
      set: (val) => emit('update:opacity', parseInt(val) || 100)
    });

    return {
      fontFamilies,
      localFontFamily,
      localFontSize,
      localTextColor,
      localHighlightColor,
      localOpacity
    };
  },

  template: `
    <div class="edit-toolbar" :class="{ visible: visible }">
      <!-- Font Selection -->
      <div class="toolbar-group">
        <label>Font:</label>
        <select
          class="toolbar-select"
          :value="fontFamily"
          @change="$emit('update:fontFamily', $event.target.value)"
        >
          <option
            v-for="font in fontFamilies"
            :key="font.value"
            :value="font.value"
          >{{ font.label }}</option>
        </select>

        <input
          type="number"
          class="toolbar-input"
          :value="fontSize"
          min="6"
          max="72"
          title="Font Size"
          @change="$emit('update:fontSize', parseInt($event.target.value) || 12)"
        >
        <span class="input-suffix">pt</span>
      </div>

      <!-- Format Buttons -->
      <div class="toolbar-group">
        <button
          class="toolbar-btn small format-btn"
          title="Bold (Ctrl+B)"
          @click="$emit('bold')"
        >
          <strong>B</strong>
        </button>
        <button
          class="toolbar-btn small format-btn"
          title="Italic (Ctrl+I)"
          @click="$emit('italic')"
        >
          <em>I</em>
        </button>
        <button
          class="toolbar-btn small format-btn"
          title="Underline (Ctrl+U)"
          @click="$emit('underline')"
        >
          <u>U</u>
        </button>
      </div>

      <!-- Colors -->
      <div class="toolbar-group">
        <label>Text:</label>
        <input
          type="color"
          class="color-picker"
          :value="textColor"
          title="Text Color"
          @change="$emit('update:textColor', $event.target.value)"
        >

        <label>Highlight:</label>
        <input
          type="color"
          class="color-picker"
          :value="highlightColor"
          title="Highlight Color"
          @change="$emit('update:highlightColor', $event.target.value)"
        >
      </div>

      <!-- Opacity -->
      <div class="toolbar-group">
        <label>Opacity:</label>
        <input
          type="range"
          class="toolbar-slider"
          :value="opacity"
          min="0"
          max="100"
          title="Opacity"
          @input="$emit('update:opacity', parseInt($event.target.value))"
        >
        <span class="input-suffix">{{ opacity }}%</span>
      </div>

      <!-- Apply/Cancel -->
      <div class="toolbar-group">
        <button class="toolbar-btn" @click="$emit('apply')">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          <span>Apply</span>
        </button>
        <button class="toolbar-btn" @click="$emit('cancel')">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
          <span>Cancel</span>
        </button>
      </div>
    </div>
  `
};

// Export to window
window.EditToolbar = EditToolbar;
