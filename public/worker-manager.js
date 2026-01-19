// ============================================
// Worker Manager - Coordinates Web Workers
// Provides high-performance PDF operations
// ============================================

class WorkerManager {
  constructor() {
    this.worker = null;
    this.taskCounter = 0;
    this.pendingTasks = new Map();
    this.isInitialized = false;
  }

  // ============================================
  // Initialization
  // ============================================

  initialize() {
    if (this.isInitialized) return;

    try {
      this.worker = new Worker('pdf-worker.js');

      this.worker.addEventListener('message', (e) => {
        this.handleWorkerMessage(e.data);
      });

      this.worker.addEventListener('error', (e) => {
        console.error('Worker error:', e);
        this.handleWorkerError(e);
      });

      this.isInitialized = true;
      console.log('Worker Manager initialized');

    } catch (error) {
      console.error('Failed to initialize worker:', error);
      this.isInitialized = false;
    }
  }

  // ============================================
  // Task Management
  // ============================================

  async executeTask(type, data, onProgress = null) {
    if (!this.isInitialized) {
      this.initialize();
    }

    const taskId = ++this.taskCounter;

    return new Promise((resolve, reject) => {
      // Store task
      this.pendingTasks.set(taskId, {
        resolve,
        reject,
        onProgress
      });

      // Send task to worker
      this.worker.postMessage({
        type,
        data,
        taskId
      });

      // Set timeout for long-running tasks (5 minutes)
      setTimeout(() => {
        if (this.pendingTasks.has(taskId)) {
          this.pendingTasks.delete(taskId);
          reject(new Error('Task timeout'));
        }
      }, 300000);
    });
  }

  handleWorkerMessage(message) {
    const { taskId, type, success, result, error, progress } = message;

    // Handle progress updates
    if (type === 'progress') {
      const tasks = Array.from(this.pendingTasks.values());
      tasks.forEach(task => {
        if (task.onProgress) {
          task.onProgress(progress);
        }
      });
      return;
    }

    // Handle task completion
    const task = this.pendingTasks.get(taskId);
    if (!task) return;

    this.pendingTasks.delete(taskId);

    if (success) {
      task.resolve(result);
    } else {
      task.reject(new Error(error));
    }
  }

  handleWorkerError(error) {
    console.error('Worker error:', error);

    // Reject all pending tasks
    this.pendingTasks.forEach((task, taskId) => {
      task.reject(new Error('Worker error: ' + error.message));
      this.pendingTasks.delete(taskId);
    });
  }

  // ============================================
  // High-Level Operations
  // ============================================

  /**
   * Extract all text from PDF
   */
  async extractText(pdfBytes, onProgress = null) {
    return this.executeTask('extractText', { pdfBytes }, onProgress);
  }

  /**
   * Extract all images from PDF
   */
  async extractImages(pdfBytes, onProgress = null) {
    return this.executeTask('extractImages', { pdfBytes }, onProgress);
  }

  /**
   * Optimize PDF size
   */
  async optimizePDF(pdfBytes, onProgress = null) {
    return this.executeTask('optimizePDF', { pdfBytes }, onProgress);
  }

  /**
   * Render thumbnails for all pages
   */
  async renderThumbnails(pdfBytes, scale = 0.2, onProgress = null) {
    return this.executeTask('renderThumbnails', { pdfBytes, scale }, onProgress);
  }

  /**
   * Search for text in PDF
   */
  async searchText(pdfBytes, query, caseSensitive = false, onProgress = null) {
    return this.executeTask('searchText', {
      pdfBytes,
      query,
      caseSensitive
    }, onProgress);
  }

  // ============================================
  // Cleanup
  // ============================================

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.pendingTasks.clear();
    this.isInitialized = false;
  }
}

// Export as global
window.WorkerManager = WorkerManager;
