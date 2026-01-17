const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

const fileRoutes = require('./routes/fileRoutes');
const authRoutes = require('./routes/authRoutes');

const app = express();
const PORT = process.env.PORT || 3002;

// Security middleware
app.use(helmet());
app.use(cors());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

// Body parsing middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Static files
app.use('/public', express.static(path.join(__dirname, 'public')));

// MongoDB connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/file_uploader', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => {
  console.log('✅ Connected to MongoDB');
})
.catch(err => console.error('❌ MongoDB connection error:', err));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'File Uploader API is running',
    timestamp: new Date().toISOString(),
    endpoints: {
      upload: 'POST /api/files/upload',
      files: 'GET /api/files',
      download: 'GET /api/files/:id/download',
      delete: 'DELETE /api/files/:id'
    }
  });
});

// API documentation endpoint
app.get('/api/docs', (req, res) => {
  res.status(200).json({
    title: 'File Uploader API',
    version: '1.0.0',
    description: 'RESTful API for file upload management using Multer and MongoDB GridFS',
    features: [
      'File upload with multiple storage options',
      'GridFS integration for large files',
      'Image processing and thumbnail generation',
      'File metadata management',
      'Secure file access with authentication',
      'File type validation and size limits',
      'Batch file operations'
    ],
    endpoints: {
      'POST /api/files/upload': 'Upload single or multiple files',
      'POST /api/files/upload/base64': 'Upload file from base64 string',
      'GET /api/files': 'Get all files with pagination and filtering',
      'GET /api/files/:id': 'Get file metadata by ID',
      'GET /api/files/:id/download': 'Download file by ID',
      'GET /api/files/:id/stream': 'Stream file by ID',
      'DELETE /api/files/:id': 'Delete file by ID',
      'PUT /api/files/:id': 'Update file metadata',
      'POST /api/files/batch/delete': 'Delete multiple files'
    },
    authentication: {
      type: 'Bearer Token',
      header: 'Authorization: Bearer <token>',
      endpoints: {
        'POST /api/auth/register': 'Register new user',
        'POST /api/auth/login': 'Login user'
      }
    }
  });
});

// File upload demo page
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
        <title>File Uploader API</title>
        <style>
            body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
            .container { background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0; }
            .upload-form { background: white; padding: 20px; border-radius: 8px; }
            input, button { margin: 10px 0; padding: 10px; width: 100%; box-sizing: border-box; }
            button { background: #007bff; color: white; border: none; cursor: pointer; }
            button:hover { background: #0056b3; }
            .result { margin-top: 20px; padding: 10px; background: #e9ecef; border-radius: 4px; }
        </style>
    </head>
    <body>
        <h1>🚀 Syntecxhub File Uploader API</h1>
        
        <div class="container">
            <h2>📚 API Documentation</h2>
            <p><strong>Base URL:</strong> <code>http://localhost:${PORT}/api</code></p>
            <p><strong>Documentation:</strong> <a href="/api/docs">/api/docs</a></p>
            <p><strong>Health Check:</strong> <a href="/api/health">/api/health</a></p>
        </div>

        <div class="container">
            <h2>📤 File Upload Demo</h2>
            <div class="upload-form">
                <h3>Upload Files</h3>
                <form id="uploadForm" enctype="multipart/form-data">
                    <input type="file" id="fileInput" name="files" multiple accept="*/*">
                    <input type="text" id="description" name="description" placeholder="File description (optional)">
                    <input type="text" id="tags" name="tags" placeholder="Tags (comma separated, optional)">
                    <button type="submit">Upload Files</button>
                </form>
                <div id="result" class="result" style="display: none;"></div>
            </div>
        </div>

        <script>
            document.getElementById('uploadForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                
                const formData = new FormData();
                const files = document.getElementById('fileInput').files;
                const description = document.getElementById('description').value;
                const tags = document.getElementById('tags').value;
                
                for (let file of files) {
                    formData.append('files', file);
                }
                
                if (description) formData.append('description', description);
                if (tags) formData.append('tags', tags);
                
                try {
                    const response = await fetch('/api/files/upload', {
                        method: 'POST',
                        body: formData
                    });
                    
                    const result = await response.json();
                    const resultDiv = document.getElementById('result');
                    resultDiv.style.display = 'block';
                    
                    if (result.success) {
                        resultDiv.innerHTML = '<h4>✅ Upload Successful!</h4><pre>' + JSON.stringify(result, null, 2) + '</pre>';
                        resultDiv.style.background = '#d4edda';
                    } else {
                        resultDiv.innerHTML = '<h4>❌ Upload Failed!</h4><pre>' + JSON.stringify(result, null, 2) + '</pre>';
                        resultDiv.style.background = '#f8d7da';
                    }
                } catch (error) {
                    const resultDiv = document.getElementById('result');
                    resultDiv.style.display = 'block';
                    resultDiv.innerHTML = '<h4>❌ Error!</h4><p>' + error.message + '</p>';
                    resultDiv.style.background = '#f8d7da';
                }
            });
        </script>
    </body>
    </html>
  `);
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  
  // Multer errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      success: false,
      message: 'File too large',
      error: 'File size exceeds the maximum limit'
    });
  }
  
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({
      success: false,
      message: 'Too many files',
      error: 'Number of files exceeds the maximum limit'
    });
  }
  
  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({
      success: false,
      message: 'Unexpected file field',
      error: 'Unexpected file field name'
    });
  }

  res.status(500).json({
    success: false,
    message: 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
    availableEndpoints: '/api/docs'
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📚 API Documentation: http://localhost:${PORT}/api/docs`);
  console.log(`🏥 Health Check: http://localhost:${PORT}/api/health`);
  console.log(`🌐 Demo Page: http://localhost:${PORT}`);
});

module.exports = app;