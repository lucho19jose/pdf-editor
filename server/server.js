const express = require('express');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Disable caching for development
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
});

// Serve static files from public directory
app.use(express.static(path.join(__dirname, '../public')));

// API Routes (for future enhancements like server-side PDF processing)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'PDF Editor Pro server is running' });
});

// Catch-all route to serve index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log('='.repeat(60));
  console.log('  PDF Editor Pro - Web Version');
  console.log('='.repeat(60));
  console.log(`  Server running at: http://localhost:${PORT}`);
  console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log('='.repeat(60));
  console.log('');
  console.log('  Available routes:');
  console.log(`    - Main App:     http://localhost:${PORT}`);
  console.log(`    - Health Check: http://localhost:${PORT}/api/health`);
  console.log('');
  console.log('  Press Ctrl+C to stop the server');
  console.log('='.repeat(60));
});

// Error handling
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});
