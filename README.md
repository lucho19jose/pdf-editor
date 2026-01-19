# PDF Editor Pro - Web Version

A full-featured PDF editor web application with support for annotations, text editing, page operations, and more. Built with PDF.js, pdf-lib, and Fabric.js.

## Features

### Core Functionalities
- **Open & View PDFs** - Drag & drop or click to open PDF files
- **Save PDFs** - Download edited PDFs with all annotations preserved
- **Page Navigation** - Navigate through pages with keyboard shortcuts
- **Zoom Controls** - Zoom in/out, fit to page

### Annotation Tools
- **Text Tool** - Add text boxes with custom fonts, sizes, and colors
- **Highlight** - Highlight text sections
- **Rectangle** - Draw rectangles
- **Circle** - Draw circles
- **Line** - Draw straight lines
- **Underline** - Underline text
- **Strikeout** - Strike through text
- **Comments** - Add comment annotations

### Page Operations
- **Rotate Pages** - Rotate left or right (90°)
- **Delete Pages** - Remove unwanted pages
- **Page Thumbnails** - Visual page navigation sidebar

### Editing Features
- **Edit Text** - Modify text appearance
- **Font Selection** - Multiple font families
- **Color Picker** - Custom colors for text and shapes
- **Opacity Control** - Adjust annotation transparency

## Installation

1. Navigate to the web-app directory:
```bash
cd web-app
```

2. Install dependencies:
```bash
npm install
```

## Running the Application

### Production Mode
```bash
npm start
```

### Development Mode (with auto-reload)
```bash
npm run dev
```

The application will be available at: **http://localhost:3000**

## Usage

### Opening a PDF
- Click the "Open" button in the toolbar
- Or drag and drop a PDF file onto the application window
- Keyboard shortcut: `Ctrl+O`

### Editing
1. Select a tool from the toolbar
2. Click or drag on the PDF canvas to add annotations
3. Use the edit toolbar to customize appearance
4. Double-click text boxes to edit content

### Saving
- Click "Save" to download the edited PDF
- Keyboard shortcut: `Ctrl+S`
- All annotations are permanently saved to the PDF

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+O` | Open PDF |
| `Ctrl+S` | Save/Download PDF |
| `V` | Select tool |
| `E` | Edit tool |
| `T` | Text tool |
| `H` | Highlight tool |
| `L` | Line tool |
| `R` | Rectangle tool |
| `O` | Circle tool |
| `+` | Zoom in |
| `-` | Zoom out |
| `Delete/Backspace` | Delete selected objects |

## Architecture

### Frontend (Browser)
- **PDF.js** - PDF rendering with WebAssembly support
- **pdf-lib** - PDF modification and annotation persistence
- **Fabric.js** - Interactive canvas for drawing and editing
- **Web Workers** - Offload heavy operations to background threads

### Backend (Node.js/Express)
- Simple static file server
- Extensible API for future server-side operations

### File Structure
```
web-app/
├── public/
│   ├── index.html          # Main HTML
│   ├── renderer.js         # Web renderer (replaces Electron IPC)
│   ├── pdf-engine.js       # Core PDF editing engine
│   ├── pdf-worker.js       # Web Worker for heavy operations
│   ├── worker-manager.js   # Worker coordination
│   ├── styles.css          # UI styles
│   ├── pdfjs/              # PDF.js library
│   └── pdflib/             # pdf-lib library
├── server/
│   └── server.js           # Express server
├── package.json
└── README.md
```

## Browser Compatibility

Works on all modern browsers:
- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Opera 76+

**Requirements:**
- JavaScript enabled
- Web Workers support
- File API support

## Differences from Electron Version

### What Changed
- **File Operations**: Uses browser File API instead of Electron IPC
- **Save**: Downloads files instead of direct file system write
- **Fabric.js**: Loaded from CDN instead of local node_modules
- **No Native Dialogs**: Uses HTML5 file input

### What Stayed the Same
- All PDF editing functionality
- PDF.js and pdf-lib libraries
- Complete annotation system
- UI/UX design
- Keyboard shortcuts
- Canvas rendering

## Development

### Adding New Features
1. Core PDF operations go in `pdf-engine.js`
2. UI logic goes in `renderer.js`
3. Heavy operations should use `pdf-worker.js`
4. Server-side features go in `server/server.js`

### Debugging
Open browser DevTools (F12) to see:
- Console logs
- Network requests
- Performance metrics
- Error messages

## Performance

- **Large PDFs**: Web Workers handle heavy operations without freezing UI
- **Memory**: Efficient binary data handling with Uint8Array
- **Rendering**: Hardware-accelerated canvas rendering
- **File Size Limit**: Browser-dependent (typically 100MB+)

## Security

- Client-side processing (PDFs never leave the browser)
- No data sent to server
- Content Security Policy enabled
- XSS protection

## Troubleshooting

### PDF.js not loading
- Check browser console for errors
- Ensure `pdfjs/` directory is present
- Verify worker path in index.html

### Fabric.js not loading
- Check internet connection (CDN required)
- Alternative: Download fabric.min.js to public folder

### Save not working
- Check browser download settings
- Verify popup blocker settings
- Ensure sufficient disk space

## License

MIT License

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## Future Enhancements

Planned features:
- [ ] Cloud storage integration
- [ ] Collaborative editing
- [ ] OCR for scanned PDFs
- [ ] PDF merging/splitting
- [ ] Form filling
- [ ] Digital signatures
- [ ] Mobile responsive design
- [ ] PWA support

---

For issues or questions, please open an issue on GitHub.
