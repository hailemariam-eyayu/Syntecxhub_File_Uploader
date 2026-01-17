const express = require('express');
const mongoose = require('mongoose');
const GridFSBucket = require('mongodb').GridFSBucket;
const File = require('../models/File');
const User = require('../models/User');
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const { validateFileMetadata } = require('../middleware/validation');
const { generateThumbnail, getFileMetadata } = require('../utils/fileUtils');
const router = express.Router();

let gfsBucket;

// Initialize GridFS bucket when MongoDB connection is ready
mongoose.connection.once('open', () => {
  gfsBucket = new GridFSBucket(mongoose.connection.db, {
    bucketName: 'uploads'
  });
  console.log('✅ GridFS bucket initialized');
});

// @route   POST /api/files/upload
// @desc    Upload single or multiple files
// @access  Public (can be protected with auth middleware)
router.post('/upload', upload.array('files', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No files uploaded'
      });
    }

    const { description, tags, isPublic = false, expiresIn } = req.body;
    const uploadedFiles = [];
    const userId = req.user?.userId;

    // Check storage quota if user is authenticated
    if (userId) {
      const user = await User.findById(userId);
      const totalSize = req.files.reduce((sum, file) => sum + file.size, 0);
      
      if (!user.hasEnoughStorage(totalSize)) {
        return res.status(400).json({
          success: false,
          message: 'Insufficient storage quota',
          details: {
            required: totalSize,
            available: user.storageRemaining,
            quota: user.storageQuota
          }
        });
      }
    }

    for (const file of req.files) {
      try {
        // Get file metadata
        const metadata = await getFileMetadata(file.path);
        
        // Calculate expiration date
        let expiresAt = null;
        if (expiresIn) {
          const expirationMs = parseInt(expiresIn) * 24 * 60 * 60 * 1000; // days to milliseconds
          expiresAt = new Date(Date.now() + expirationMs);
        }

        // Create file document
        const fileDoc = new File({
          filename: file.filename,
          originalName: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
          encoding: file.encoding,
          path: file.path,
          storageType: 'local',
          description: description || `Uploaded file: ${file.originalname}`,
          tags: tags ? tags.split(',').map(tag => tag.trim()) : [],
          isPublic: isPublic === 'true',
          metadata,
          checksum: metadata.checksum,
          expiresAt,
          uploadedBy: userId
        });

        await fileDoc.save();

        // Generate thumbnail for images
        if (file.mimetype.startsWith('image/')) {
          try {
            const thumbnailPath = await generateThumbnail(file.path, file.filename);
            fileDoc.thumbnailPath = thumbnailPath;
            await fileDoc.save();
          } catch (thumbnailError) {
            console.warn('Thumbnail generation failed:', thumbnailError.message);
          }
        }

        // Update user storage usage
        if (userId) {
          const user = await User.findById(userId);
          await user.updateStorageUsage(file.size);
        }

        uploadedFiles.push({
          id: fileDoc._id,
          filename: fileDoc.filename,
          originalName: fileDoc.originalName,
          mimetype: fileDoc.mimetype,
          size: fileDoc.size,
          humanSize: fileDoc.humanSize,
          url: fileDoc.url,
          thumbnailUrl: fileDoc.thumbnailUrl,
          category: fileDoc.category,
          metadata: fileDoc.metadata
        });
      } catch (fileError) {
        console.error(`Error processing file ${file.originalname}:`, fileError);
        // Continue with other files
      }
    }

    if (uploadedFiles.length === 0) {
      return res.status(500).json({
        success: false,
        message: 'Failed to process any files'
      });
    }

    res.status(201).json({
      success: true,
      message: `Successfully uploaded ${uploadedFiles.length} file(s)`,
      data: {
        files: uploadedFiles,
        totalFiles: uploadedFiles.length,
        totalSize: uploadedFiles.reduce((sum, file) => sum + file.size, 0)
      }
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({
      success: false,
      message: 'File upload failed',
      error: error.message
    });
  }
});

// @route   POST /api/files/upload/base64
// @desc    Upload file from base64 string
// @access  Public
router.post('/upload/base64', async (req, res) => {
  try {
    const { base64Data, filename, mimetype, description, tags, isPublic = false } = req.body;

    if (!base64Data || !filename || !mimetype) {
      return res.status(400).json({
        success: false,
        message: 'base64Data, filename, and mimetype are required'
      });
    }

    // Remove data URL prefix if present
    const base64String = base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64String, 'base64');
    const fileSize = buffer.length;

    const userId = req.user?.userId;

    // Check storage quota if user is authenticated
    if (userId) {
      const user = await User.findById(userId);
      if (!user.hasEnoughStorage(fileSize)) {
        return res.status(400).json({
          success: false,
          message: 'Insufficient storage quota'
        });
      }
    }

    // Create file document
    const fileDoc = new File({
      filename: `base64_${Date.now()}_${filename}`,
      originalName: filename,
      mimetype,
      size: fileSize,
      storageType: 'base64',
      base64Data: base64String,
      description: description || `Base64 uploaded file: ${filename}`,
      tags: tags ? tags.split(',').map(tag => tag.trim()) : [],
      isPublic: isPublic === 'true',
      uploadedBy: userId
    });

    await fileDoc.save();

    // Update user storage usage
    if (userId) {
      const user = await User.findById(userId);
      await user.updateStorageUsage(fileSize);
    }

    res.status(201).json({
      success: true,
      message: 'File uploaded successfully from base64',
      data: {
        file: {
          id: fileDoc._id,
          filename: fileDoc.filename,
          originalName: fileDoc.originalName,
          mimetype: fileDoc.mimetype,
          size: fileDoc.size,
          humanSize: fileDoc.humanSize,
          url: fileDoc.url,
          category: fileDoc.category
        }
      }
    });
  } catch (error) {
    console.error('Base64 upload error:', error);
    res.status(500).json({
      success: false,
      message: 'Base64 upload failed',
      error: error.message
    });
  }
});

// @route   GET /api/files
// @desc    Get all files with pagination and filtering
// @access  Public
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      search,
      category,
      mimetype,
      isPublic,
      uploadedBy,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    // Build query object
    const query = {};
    
    if (search) {
      query.$or = [
        { originalName: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } }
      ];
    }
    
    if (category) query.category = category;
    if (mimetype) query.mimetype = { $regex: mimetype, $options: 'i' };
    if (isPublic !== undefined) query.isPublic = isPublic === 'true';
    if (uploadedBy) query.uploadedBy = uploadedBy;

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

    // Execute query
    const files = await File.find(query)
      .populate('uploadedBy', 'name email')
      .sort(sortOptions)
      .skip(skip)
      .limit(parseInt(limit))
      .lean();

    const totalFiles = await File.countDocuments(query);
    const totalPages = Math.ceil(totalFiles / parseInt(limit));

    res.status(200).json({
      success: true,
      message: 'Files retrieved successfully',
      data: {
        files,
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalFiles,
          hasNextPage: parseInt(page) < totalPages,
          hasPrevPage: parseInt(page) > 1,
          limit: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get files error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve files',
      error: error.message
    });
  }
});

// @route   GET /api/files/stats
// @desc    Get file storage statistics
// @access  Public
router.get('/stats', async (req, res) => {
  try {
    const [storageStats, categoryStats] = await Promise.all([
      File.getStorageStats(),
      File.getCategoryStats()
    ]);

    res.status(200).json({
      success: true,
      message: 'File statistics retrieved successfully',
      data: {
        storage: storageStats[0] || {
          totalFiles: 0,
          totalSize: 0,
          averageSize: 0,
          totalDownloads: 0,
          totalSizeGB: 0
        },
        categories: categoryStats
      }
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve statistics',
      error: error.message
    });
  }
});

// @route   GET /api/files/:id
// @desc    Get file metadata by ID
// @access  Public
router.get('/:id', async (req, res) => {
  try {
    const file = await File.findById(req.params.id)
      .populate('uploadedBy', 'name email');
    
    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    // Check if file is expired
    if (file.isExpired()) {
      return res.status(410).json({
        success: false,
        message: 'File has expired'
      });
    }

    res.status(200).json({
      success: true,
      message: 'File metadata retrieved successfully',
      data: { file }
    });
  } catch (error) {
    console.error('Get file error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid file ID format'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve file',
      error: error.message
    });
  }
});

// @route   GET /api/files/:id/download
// @desc    Download file by ID
// @access  Public
router.get('/:id/download', async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    
    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    // Check if file is expired
    if (file.isExpired()) {
      return res.status(410).json({
        success: false,
        message: 'File has expired'
      });
    }

    // Increment download count
    await file.incrementDownloadCount();

    if (file.storageType === 'local') {
      res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
      res.setHeader('Content-Type', file.mimetype);
      res.download(file.path, file.originalName);
    } else if (file.storageType === 'base64') {
      const buffer = Buffer.from(file.base64Data, 'base64');
      res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
      res.setHeader('Content-Type', file.mimetype);
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } else {
      res.status(400).json({
        success: false,
        message: 'File storage type not supported for direct download'
      });
    }
  } catch (error) {
    console.error('Download file error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid file ID format'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to download file',
      error: error.message
    });
  }
});

// @route   GET /api/files/:id/stream
// @desc    Stream file by ID (for GridFS files)
// @access  Public
router.get('/:id/stream', async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    
    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    if (file.storageType !== 'gridfs') {
      return res.status(400).json({
        success: false,
        message: 'File is not stored in GridFS'
      });
    }

    // Check if file is expired
    if (file.isExpired()) {
      return res.status(410).json({
        success: false,
        message: 'File has expired'
      });
    }

    if (!gfsBucket) {
      return res.status(500).json({
        success: false,
        message: 'GridFS not initialized'
      });
    }

    // Increment download count
    await file.incrementDownloadCount();

    res.setHeader('Content-Type', file.mimetype);
    res.setHeader('Content-Disposition', `inline; filename="${file.originalName}"`);

    const downloadStream = gfsBucket.openDownloadStream(file.gridfsId);
    
    downloadStream.on('error', (error) => {
      console.error('GridFS stream error:', error);
      if (!res.headersSent) {
        res.status(404).json({
          success: false,
          message: 'File not found in GridFS'
        });
      }
    });

    downloadStream.pipe(res);
  } catch (error) {
    console.error('Stream file error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid file ID format'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to stream file',
      error: error.message
    });
  }
});

// @route   PUT /api/files/:id
// @desc    Update file metadata
// @access  Private
router.put('/:id', auth, validateFileMetadata, async (req, res) => {
  try {
    const { description, tags, isPublic } = req.body;
    
    const file = await File.findById(req.params.id);
    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    // Check if user owns the file or is admin
    if (file.uploadedBy && file.uploadedBy.toString() !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only update your own files.'
      });
    }

    // Update fields
    if (description !== undefined) file.description = description;
    if (tags !== undefined) file.tags = tags.split(',').map(tag => tag.trim());
    if (isPublic !== undefined) file.isPublic = isPublic;

    await file.save();

    res.status(200).json({
      success: true,
      message: 'File metadata updated successfully',
      data: { file }
    });
  } catch (error) {
    console.error('Update file error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid file ID format'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to update file',
      error: error.message
    });
  }
});

// @route   DELETE /api/files/:id
// @desc    Delete file by ID
// @access  Private
router.delete('/:id', auth, async (req, res) => {
  try {
    const file = await File.findById(req.params.id);
    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    // Check if user owns the file or is admin
    if (file.uploadedBy && file.uploadedBy.toString() !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only delete your own files.'
      });
    }

    // Delete physical file based on storage type
    if (file.storageType === 'local') {
      const fs = require('fs').promises;
      try {
        await fs.unlink(file.path);
        if (file.thumbnailPath) {
          await fs.unlink(file.thumbnailPath);
        }
      } catch (fsError) {
        console.warn('Failed to delete physical file:', fsError.message);
      }
    } else if (file.storageType === 'gridfs' && gfsBucket) {
      try {
        await gfsBucket.delete(file.gridfsId);
      } catch (gridfsError) {
        console.warn('Failed to delete GridFS file:', gridfsError.message);
      }
    }

    // Update user storage usage
    if (file.uploadedBy) {
      const user = await User.findById(file.uploadedBy);
      if (user) {
        await user.updateStorageUsage(-file.size);
      }
    }

    // Delete file document
    await File.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: 'File deleted successfully'
    });
  } catch (error) {
    console.error('Delete file error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid file ID format'
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to delete file',
      error: error.message
    });
  }
});

module.exports = router;