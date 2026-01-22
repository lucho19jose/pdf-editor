// ============================================
// MainToolbar Component - Main application toolbar
// ============================================

const MainToolbar = {
  name: 'MainToolbar',
  components: {
    ToolButton: window.ToolButton
  },
  props: {
    currentTool: {
      type: String,
      default: 'select'
    },
    documentLoaded: {
      type: Boolean,
      default: false
    },
    canSave: {
      type: Boolean,
      default: false
    },
    zoomLevel: {
      type: Number,
      default: 100
    }
  },
  emits: ['open', 'save', 'save-as', 'tool-selected', 'zoom-in', 'zoom-out', 'fit-page', 'rotate-left', 'rotate-right', 'delete-page'],

  setup(props, { emit }) {
    const { computed } = Vue;

    // Tool definitions with icons
    const fileTools = [
      {
        name: 'open',
        label: 'Open',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 20H5V4h9l5 5v11zm-9-1h8v-1h-8v1zm0-3h8v-1h-8v1zm0-3h8v-1h-8v1zm-4-2h3V7H6v4z"/></svg>`,
        action: 'open',
        requiresDoc: false
      },
      {
        name: 'save',
        label: 'Save',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/></svg>`,
        action: 'save',
        requiresDoc: true
      },
      {
        name: 'saveAs',
        label: 'Save As',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 12v7H5v-7H3v7c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-7h-2zm-6 .67l2.59-2.58L17 11.5l-5 5-5-5 1.41-1.41L11 12.67V3h2z"/></svg>`,
        action: 'save-as',
        requiresDoc: true
      }
    ];

    const editTools = [
      {
        name: 'select',
        label: 'Select',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 2l10 10-4 1 2 5-2.5 1-2-5-3.5 3z"/></svg>`,
        shortcut: 'V'
      },
      {
        name: 'edit',
        label: 'Edit',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`,
        shortcut: 'E'
      },
      {
        name: 'addText',
        label: 'Add Text',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 4v3h5.5v12h3V7H19V4z"/></svg>`,
        shortcut: 'T'
      }
    ];

    const annotationTools = [
      {
        name: 'highlight',
        label: 'Highlight',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 14l3 3-2 2H2v-5l2-2 2 2zm11.5-8.5l-5 5L15 13l5-5-2.5-2.5zM14 6l3-3 3 3-1 1-5-5-1 1 1 3z"/></svg>`,
        shortcut: 'H'
      },
      {
        name: 'underline',
        label: 'Underline',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6zm-7 2v2h14v-2H5z"/></svg>`,
        shortcut: 'U'
      },
      {
        name: 'strikeout',
        label: 'Strike',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 19h4v-3h-4v3zM5 4v3h5v3h4V7h5V4H5zM3 14h18v-2H3v2z"/></svg>`,
        shortcut: 'S'
      }
    ];

    const shapeTools = [
      {
        name: 'comment',
        label: 'Comment',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z"/></svg>`,
        shortcut: 'C'
      },
      {
        name: 'addImage',
        label: 'Image',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>`,
        shortcut: 'I'
      },
      {
        name: 'line',
        label: 'Line',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.5 18.5L18.5 3.5l2 2L5.5 20.5z"/></svg>`,
        shortcut: 'L'
      },
      {
        name: 'rectangle',
        label: 'Rectangle',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14z"/></svg>`,
        shortcut: 'R'
      },
      {
        name: 'circle',
        label: 'Circle',
        icon: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z"/></svg>`,
        shortcut: 'O'
      }
    ];

    const handleFileAction = (action) => {
      emit(action);
    };

    const handleToolSelect = (tool) => {
      emit('tool-selected', tool);
    };

    return {
      fileTools,
      editTools,
      annotationTools,
      shapeTools,
      handleFileAction,
      handleToolSelect
    };
  },

  template: `
    <div class="toolbar">
      <!-- File Operations -->
      <div class="toolbar-group">
        <button
          v-for="tool in fileTools"
          :key="tool.name"
          class="toolbar-btn"
          :disabled="tool.requiresDoc && !documentLoaded"
          :title="tool.label"
          @click="handleFileAction(tool.action)"
        >
          <span v-html="tool.icon"></span>
          <span>{{ tool.label }}</span>
        </button>
        <div class="toolbar-separator"></div>
      </div>

      <!-- Edit Tools -->
      <div class="toolbar-group tools-group">
        <button
          v-for="tool in editTools"
          :key="tool.name"
          class="toolbar-btn tool-btn"
          :class="{ active: currentTool === tool.name }"
          :disabled="!documentLoaded"
          :title="tool.label + (tool.shortcut ? ' (' + tool.shortcut + ')' : '')"
          :data-tool="tool.name"
          @click="handleToolSelect(tool.name)"
        >
          <span v-html="tool.icon"></span>
          <span>{{ tool.label }}</span>
        </button>
        <div class="toolbar-separator"></div>

        <!-- Annotation Tools -->
        <button
          v-for="tool in annotationTools"
          :key="tool.name"
          class="toolbar-btn tool-btn"
          :class="{ active: currentTool === tool.name }"
          :disabled="!documentLoaded"
          :title="tool.label + (tool.shortcut ? ' (' + tool.shortcut + ')' : '')"
          :data-tool="tool.name"
          @click="handleToolSelect(tool.name)"
        >
          <span v-html="tool.icon"></span>
          <span>{{ tool.label }}</span>
        </button>
        <div class="toolbar-separator"></div>

        <!-- Shape Tools -->
        <button
          v-for="tool in shapeTools"
          :key="tool.name"
          class="toolbar-btn tool-btn"
          :class="{ active: currentTool === tool.name }"
          :disabled="!documentLoaded"
          :title="tool.label + (tool.shortcut ? ' (' + tool.shortcut + ')' : '')"
          :data-tool="tool.name"
          @click="handleToolSelect(tool.name)"
        >
          <span v-html="tool.icon"></span>
          <span>{{ tool.label }}</span>
        </button>
        <div class="toolbar-separator"></div>
      </div>

      <!-- Page Operations -->
      <div class="toolbar-group page-tools-group">
        <button
          class="toolbar-btn"
          :disabled="!documentLoaded"
          title="Rotate Left"
          @click="$emit('rotate-left')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M7.11 8.53L5.7 7.11C4.8 8.27 4.24 9.61 4.07 11h2.02c.14-.87.49-1.72 1.02-2.47zM6.09 13H4.07c.17 1.39.72 2.73 1.62 3.89l1.41-1.42c-.52-.75-.87-1.59-1.01-2.47zm1.01 5.32c1.16.9 2.51 1.44 3.9 1.61V17.9c-.87-.15-1.71-.49-2.46-1.03L7.1 18.32zM13 4.07V1L8.45 5.55 13 10V6.09c2.84.48 5 2.94 5 5.91s-2.16 5.43-5 5.91v2.02c3.95-.49 7-3.85 7-7.93s-3.05-7.44-7-7.93z"/></svg>
          <span>Rotate L</span>
        </button>
        <button
          class="toolbar-btn"
          :disabled="!documentLoaded"
          title="Rotate Right"
          @click="$emit('rotate-right')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.55 5.55L11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45zM19.93 11c-.17-1.39-.72-2.73-1.62-3.89l-1.42 1.42c.54.75.88 1.6 1.02 2.47h2.02zM13 17.9v2.02c1.39-.17 2.74-.71 3.9-1.61l-1.44-1.44c-.75.54-1.59.89-2.46 1.03zm3.89-2.42l1.42 1.41c.9-1.16 1.45-2.5 1.62-3.89h-2.02c-.14.87-.48 1.72-1.02 2.48z"/></svg>
          <span>Rotate R</span>
        </button>
        <button
          class="toolbar-btn"
          :disabled="!documentLoaded"
          title="Delete Page"
          @click="$emit('delete-page')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          <span>Delete</span>
        </button>
        <div class="toolbar-separator"></div>
      </div>

      <!-- Zoom Controls -->
      <div class="toolbar-group zoom-group">
        <button
          class="toolbar-btn small"
          title="Zoom Out (-)"
          @click="$emit('zoom-out')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13H5v-2h14v2z"/></svg>
        </button>
        <span class="zoom-level">{{ zoomLevel }}%</span>
        <button
          class="toolbar-btn small"
          title="Zoom In (+)"
          @click="$emit('zoom-in')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
        </button>
        <button
          class="toolbar-btn small"
          title="Fit Page"
          @click="$emit('fit-page')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v4h2V5h4V3H5c-1.1 0-2 .9-2 2zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg>
        </button>
      </div>
    </div>
  `
};

// Export to window
window.MainToolbar = MainToolbar;
