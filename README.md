# Syntecxhub File Uploader

A comprehensive RESTful API for file upload management using Multer middleware and MongoDB GridFS storage with advanced features like thumbnail generation, file validation, and storage quota management.

## 🚀 Features

- **Multiple Storage Options**: Local storage, MongoDB GridFS, and Base64 encoding
- **File Upload**: Single and multiple file uploads with Multer middleware
- **File Validation**: MIME type validation and file signature verification
- **Image Processing**: Automatic thumbnail generation using Sharp
- **Storage Management**: User storage quotas and usage tracking
- **File Metadata**: Comprehensive file information and statistics
- **Security**: JWT authentication and file access control
- **Error Handling**: Comprehensive error handling and validation
- **File Operations**: Download, stream, update, and delete operations

## 📋 Prerequisites

- Node.js (v14 or higher)
- MongoDB (local or cloud instance)
- npm or yarn package manager

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/hailemariam-eyayu/Syntecxhub_File_Uploader.git
   cd Syntecxhub_File_Uploader
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment Setup**
   ```bash
   cp .env.example .env
   ```
   Update the `.env` file with your configuration.

4. **Start the server**
   ```bash
   npm run dev
   ```

5. **Visit the demo page**
   Open `http://localhost:3002` in your browser to see the upload demo.

## 📚 API Documentation

### Base URL
```
http://localhost:3002/api
```

### File Upload Endpoints

#### Upload Files (Multipart)
```http
POST /api/files/upload
Content-Type: multipart/form-data

Form Data:
- files: File(s) to upload (max 10 files, 100MB each)
- description: Optional file description
- tags: Optional comma-separated tags
- isPublic: Boolean for public access
- expiresIn: Optional expiration in days
```

#### Upload File (Base64)
```http
POST /api/files/upload/base64
Content-Type: application/json

{
  "base64Data": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "filename": "image.png",
  "mimetype": "image/png",
  "description": "Optional description",
  "tags": "tag1,tag2",
  "isPublic": false
}
```

### File Management Endpoints

#### Get All Files
```http
GET /api/files?page=1&limit=20&search=document&category=image&mimetype=pdf&isPublic=true&sortBy=createdAt&sortOrder=desc
```

#### Get File Metadata
```http
GET /api/files/:id
```

#### Download File
```http
GET /api/files/:id/download
```

#### Stream File (GridFS)
```http
GET /api/files/:id/stream
```

#### Update File Metadata (Auth Required)
```http
PUT /api/files/:id
Authorization: Bearer <token>

{
  "description": "Updated description",
  "tags": "new,tags",
  "isPublic": true
}
```

#### Delete File (Auth Required)
```http
DELETE /api/files/:id
Authorization: Bearer <token>
```

#### Get File Statistics
```http
GET /api/files/stats
```

### Authentication Endpoints

#### Register User
```http
POST /api/auth/register

{
  "name": "John Doe",
  "email": "john@example.com",
  "password": "password123",
  "role": "user",
  "storageQuota": 1073741824
}
```

#### Login User
```http
POST /api/auth/login

{
  "email": "john@example.com",
  "password": "password123"
}
```

#### Get Profile (Auth Required)
```http
GET /api/auth/profile
Authorization: Bearer <token>
```

## 🔧 Supported File Types

### Images
- JPEG, JPG, PNG, GIF, WebP, SVG, BMP, TIFF

### Documents
- PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, CSV, RTF

### Archives
- ZIP, RAR, 7Z, TAR, GZ

### Audio
- MP3, WAV, OGG, AAC, FLAC

### Video
- MP4, AVI, MOV, WebM, FLV

### Other
- JSON, XML, HTML

## 📊 File Storage Options

### 1. Local Storage
- Files stored in `uploads/` directory
- Direct file system access
- Automatic thumbnail generation for images

### 2. MongoDB GridFS
- Large file storage in MongoDB
- Streaming support
- Automatic chunking for files > 16MB

### 3. Base64 Storage
- Files stored as base64 strings in MongoDB
- Suitable for small files
- Direct embedding in responses

## 🔒 Security Features

- **JWT Authentication**: Secure API endpoints
- **File Validation**: MIME type and file signature verification
- **Storage Quotas**: User-based storage limits
- **Access Control**: Public/private file access
- **Rate Limiting**: Prevent API abuse
- **File Size Limits**: Configurable upload limits

## 📈 Advanced Features

### Thumbnail Generation
Automatic thumbnail generation for image files using Sharp:
- 300x300px maximum size
- WebP format for optimization
- Maintains aspect ratio

### File Metadata
Comprehensive file information:
- File size and human-readable format
- MIME type and category
- Upload timestamp and last access
- Download count tracking
- Image dimensions (for images)
- File checksum (MD5)

### Storage Analytics
- Total storage usage statistics
- Category-wise file distribution
- User storage quota tracking
- Download statistics

## 🏗️ Project Structure

```
Syntecxhub_File_Uploader/
├── models/
│   ├── File.js              # File model with metadata
│   └── User.js              # User model with storage quotas
├── routes/
│   ├── fileRoutes.js        # File upload and management routes
│   └── authRoutes.js        # Authentication routes
├── middleware/
│   ├── auth.js              # JWT authentication middleware
│   ├── upload.js            # Multer upload configuration
│   └── validation.js        # Input validation middleware
├── utils/
│   └── fileUtils.js         # File processing utilities
├── uploads/                 # File storage directory
│   ├── temp/               # Temporary upload directory
│   └── thumbnails/         # Generated thumbnails
├── server.js               # Main server file
└── README.md               # Project documentation
```

## 🧪 Testing with Postman

1. **Register/Login** to get JWT token
2. **Upload files** using multipart/form-data
3. **Test Base64 upload** with encoded file data
4. **Download files** using file IDs
5. **Update metadata** with authentication
6. **Check statistics** for storage analytics

## 📝 Response Format

### Success Response
```json
{
  "success": true,
  "message": "Files uploaded successfully",
  "data": {
    "files": [...],
    "totalFiles": 2,
    "totalSize": 1048576
  }
}
```

### Error Response
```json
{
  "success": false,
  "message": "File upload failed",
  "error": "File too large",
  "maxSize": "100MB"
}
```

## 🚀 Demo Page

Visit `http://localhost:3002` to access the interactive demo page with:
- File upload form
- Real-time upload progress
- Response visualization
- API documentation links

## 👨‍💻 Author

**Hailemariam Eyayu**
- GitHub: [@hailemariam-eyayu](https://github.com/hailemariam-eyayu)
- LinkedIn: [Hailemariam Eyayu](https://linkedin.com/in/hailemariam-eyayu)

## 🙏 Acknowledgments

- Built for Syntecxhub Internship Program
- Multer for file upload handling
- Sharp for image processing
- MongoDB GridFS for large file storage