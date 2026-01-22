// ============================================
// Sidebar Component - Page thumbnails and navigation
// ============================================

const Sidebar = {
  name: 'Sidebar',
  props: {
    totalPages: {
      type: Number,
      default: 0
    },
    currentPage: {
      type: Number,
      default: 1
    },
    collapsed: {
      type: Boolean,
      default: false
    }
  },
  emits: ['page-select', 'toggle'],

  setup(props, { emit }) {
    const { computed, ref } = Vue;

    // Generate page numbers array
    const pages = computed(() => {
      return Array.from({ length: props.totalPages }, (_, i) => i + 1);
    });

    const handlePageClick = (pageNum) => {
      if (pageNum !== props.currentPage) {
        emit('page-select', pageNum);
      }
    };

    const toggleSidebar = () => {
      emit('toggle');
    };

    return {
      pages,
      handlePageClick,
      toggleSidebar
    };
  },

  template: `
    <div class="sidebar" :class="{ collapsed: collapsed }">
      <div class="sidebar-header">
        <span v-if="!collapsed">Pages</span>
        <button class="sidebar-toggle" title="Toggle Sidebar" @click="toggleSidebar">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z"/>
          </svg>
        </button>
      </div>
      <div class="thumbnails-container" v-if="!collapsed">
        <div
          v-for="page in pages"
          :key="page"
          class="thumbnail"
          :class="{ active: page === currentPage }"
          @click="handlePageClick(page)"
        >
          <div class="thumbnail-placeholder">
            {{ page }}
          </div>
          <div class="thumbnail-label">Page {{ page }}</div>
        </div>
      </div>
    </div>
  `
};

// ============================================
// PropertiesPanel Component - Document and selection properties
// ============================================

const PropertiesPanel = {
  name: 'PropertiesPanel',
  props: {
    visible: {
      type: Boolean,
      default: false
    },
    totalPages: {
      type: Number,
      default: 0
    },
    fileSize: {
      type: String,
      default: '-'
    },
    selectedText: {
      type: String,
      default: ''
    }
  },
  emits: ['close', 'text-change'],

  setup(props, { emit }) {
    const { ref, watch } = Vue;

    const localText = ref(props.selectedText);

    watch(() => props.selectedText, (newText) => {
      localText.value = newText;
    });

    const handleTextChange = (event) => {
      localText.value = event.target.value;
      emit('text-change', localText.value);
    };

    return {
      localText,
      handleTextChange
    };
  },

  template: `
    <div class="properties-panel" :class="{ visible: visible }">
      <div class="panel-header">
        <span>Properties</span>
        <button class="panel-close" @click="$emit('close')">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
          </svg>
        </button>
      </div>
      <div class="panel-content">
        <div class="property-group">
          <h4>Document Info</h4>
          <div class="property-row">
            <span class="property-label">Pages:</span>
            <span class="property-value">{{ totalPages || '-' }}</span>
          </div>
          <div class="property-row">
            <span class="property-label">Size:</span>
            <span class="property-value">{{ fileSize }}</span>
          </div>
        </div>
        <div class="property-group" v-if="selectedText">
          <h4>Selected Text</h4>
          <div class="property-row">
            <span class="property-label">Content:</span>
          </div>
          <textarea
            class="property-textarea"
            :value="localText"
            @input="handleTextChange"
            placeholder="Select text to edit..."
          ></textarea>
        </div>
      </div>
    </div>
  `
};

// ============================================
// StatusBar Component - Bottom status bar with navigation
// ============================================

const StatusBar = {
  name: 'StatusBar',
  props: {
    statusText: {
      type: String,
      default: 'Ready'
    },
    currentPage: {
      type: Number,
      default: 1
    },
    totalPages: {
      type: Number,
      default: 0
    }
  },
  emits: ['prev-page', 'next-page', 'page-input'],

  setup(props, { emit }) {
    const { ref, watch } = Vue;

    const pageInputValue = ref(props.currentPage);

    watch(() => props.currentPage, (newPage) => {
      pageInputValue.value = newPage;
    });

    const handlePageInput = (event) => {
      const value = parseInt(event.target.value);
      if (value && value >= 1 && value <= props.totalPages) {
        emit('page-input', value);
      }
    };

    const handleKeydown = (event) => {
      if (event.key === 'Enter') {
        handlePageInput(event);
        event.target.blur();
      }
    };

    return {
      pageInputValue,
      handlePageInput,
      handleKeydown
    };
  },

  template: `
    <div class="status-bar">
      <div class="status-left">
        <span>{{ statusText }}</span>
      </div>
      <div class="status-center">
        <button
          class="page-nav-btn"
          :disabled="currentPage <= 1"
          title="Previous Page"
          @click="$emit('prev-page')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z"/>
          </svg>
        </button>
        <span class="page-indicator">
          <input
            type="number"
            class="page-input"
            :value="pageInputValue"
            min="1"
            :max="totalPages"
            @change="handlePageInput"
            @keydown="handleKeydown"
          >
          <span>/ {{ totalPages || 0 }}</span>
        </span>
        <button
          class="page-nav-btn"
          :disabled="currentPage >= totalPages"
          title="Next Page"
          @click="$emit('next-page')"
        >
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z"/>
          </svg>
        </button>
      </div>
      <div class="status-right">
        <span>-</span>
      </div>
    </div>
  `
};

// Export to window
window.Sidebar = Sidebar;
window.PropertiesPanel = PropertiesPanel;
window.StatusBar = StatusBar;
