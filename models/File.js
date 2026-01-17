const mongoose = require('mongoose');

const fileSchema = new mongoose.Schema({
  filename: {
    type: String,
    required: [true, 'Filename is required']
  },
  originalName: {
    type: String,
    required: [true, 'Original filename is required']
  },
  mimetype: {
    type: String,
    required: [true, 'MIME type is required']
  },
  size: {
    type: Number,
    required: [true, 'File size is required'],
    min: [0, 'File size cannot be negative']
  },
  encoding: {
    type: String,
    default: '7bit'
  },
  path: {
    type: String,
    required: function() {
      return this.storageType === 'local';
    }
  },
  gridfsId: {
    type: mongoose.Schema.Types.ObjectId,
    required: function() {
      return this.storageType === 'gridfs';
    }
  },
  storageType: {
    type: String,
    enum: ['local', 'gridfs', 'base64'],
    required: true,
    default: 'local'
  },
  base64Data: {
    type: String,
    required: function() {
      return this.storageType === 'base64';
    }
  },
  description: {
    type: String,
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  tags: [{
    type: String,
    trim: true,
    lowercase: true
  }],
  category: {
    type: String,
    enum: ['image', 'document', 'video', 'audio', 'archive', 'other'],
    default: 'other'
  },
  isPublic: {
    type: Boolean,
    default: false
  },
  downloadCount: {
    type: Number,
    default: 0,
    min: [0, 'Download count cannot be negative']
  },
  metadata: {
    width: Number,
    height: Number,
    duration: Number, // for video/audio files
    pages: Number, // for documents
    compression: String,
    colorSpace: String,
    hasAlpha: Boolean
  },
  thumbnailPath: {
    type: String
  },
  checksum: {
    type: String,
    index: true
  },
  expiresAt: {
    type: Date,
    index: { expireAfterSeconds: 0 }
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastAccessed: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for better query performance
fileSchema.index({ mimetype: 1 });
fileSchema.index({ category: 1 });
fileSchema.index({ tags: 1 });
fileSchema.index({ uploadedBy: 1, createdAt: -1 });
fileSchema.index({ isPublic: 1, createdAt: -1 });
fileSchema.index({ checksum: 1 });

// Virtual for file extension
fileSchema.virtual('extension').get(function() {
  if (this.originalName) {
    const parts = this.originalName.split('.');
    return parts.length > 1 ? parts.pop().toLowerCase() : '';
  }
  return '';
});

// Virtual for human readable file size
fileSchema.virtual('humanSize').get(function() {
  const bytes = this.size;
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
});

// Virtual for file URL
fileSchema.virtual('url').get(function() {
  if (this.storageType === 'local' && this.path) {
    return `/api/files/${this._id}/download`;
  } else if (this.storageType === 'gridfs') {
    return `/api/files/${this._id}/stream`;
  } else if (this.storageType === 'base64') {
    return `data:${this.mimetype};base64,${this.base64Data}`;
  }
  return null;
});

// Virtual for thumbnail URL
fileSchema.virtual('thumbnailUrl').get(function() {
  if (this.thumbnailPath) {
    return `/api/files/${this._id}/thumbnail`;
  }
  return null;
});

// Pre-save middleware to set category based on mimetype
fileSchema.pre('save', function(next) {
  if (this.isModified('mimetype')) {
    const mimetype = this.mimetype.toLowerCase();
    
    if (mimetype.startsWith('image/')) {
      this.category = 'image';
    } else if (mimetype.startsWith('video/')) {
      this.category = 'video';
    } else if (mimetype.startsWith('audio/')) {
      this.category = 'audio';
    } else if (mimetype.includes('pdf') || mimetype.includes('document') || 
               mimetype.includes('text') || mimetype.includes('spreadsheet') ||
               mimetype.includes('presentation')) {
      this.category = 'document';
    } else if (mimetype.includes('zip') || mimetype.includes('rar') || 
               mimetype.includes('tar') || mimetype.includes('gzip')) {
      this.category = 'archive';
    } else {
      this.category = 'other';
    }
  }
  next();
});

// Method to increment download count
fileSchema.methods.incrementDownloadCount = function() {
  this.downloadCount += 1;
  this.lastAccessed = new Date();
  return this.save({ validateBeforeSave: false });
};

// Method to check if file is expired
fileSchema.methods.isExpired = function() {
  return this.expiresAt && this.expiresAt < new Date();
};

// Static method to find files by category
fileSchema.statics.findByCategory = function(category, options = {}) {
  const query = { category };
  if (options.isPublic !== undefined) {
    query.isPublic = options.isPublic;
  }
  
  return this.find(query)
    .populate('uploadedBy', 'name email')
    .sort(options.sort || { createdAt: -1 })
    .limit(options.limit || 20);
};

// Static method to search files
fileSchema.statics.searchFiles = function(searchTerm, options = {}) {
  const query = {
    $or: [
      { originalName: { $regex: searchTerm, $options: 'i' } },
      { description: { $regex: searchTerm, $options: 'i' } },
      { tags: { $in: [new RegExp(searchTerm, 'i')] } }
    ]
  };
  
  if (options.category) {
    query.category = options.category;
  }
  
  if (options.mimetype) {
    query.mimetype = { $regex: options.mimetype, $options: 'i' };
  }
  
  return this.find(query)
    .populate('uploadedBy', 'name email')
    .sort(options.sort || { createdAt: -1 })
    .limit(options.limit || 20);
};

// Static method to get storage statistics
fileSchema.statics.getStorageStats = function() {
  return this.aggregate([
    {
      $group: {
        _id: null,
        totalFiles: { $sum: 1 },
        totalSize: { $sum: '$size' },
        averageSize: { $avg: '$size' },
        totalDownloads: { $sum: '$downloadCount' }
      }
    },
    {
      $project: {
        _id: 0,
        totalFiles: 1,
        totalSize: 1,
        averageSize: { $round: ['$averageSize', 2] },
        totalDownloads: 1,
        totalSizeGB: { $round: [{ $divide: ['$totalSize', 1073741824] }, 2] }
      }
    }
  ]);
};

// Static method to get category statistics
fileSchema.statics.getCategoryStats = function() {
  return this.aggregate([
    {
      $group: {
        _id: '$category',
        count: { $sum: 1 },
        totalSize: { $sum: '$size' },
        averageSize: { $avg: '$size' }
      }
    },
    {
      $project: {
        category: '$_id',
        count: 1,
        totalSize: 1,
        averageSize: { $round: ['$averageSize', 2] },
        totalSizeMB: { $round: [{ $divide: ['$totalSize', 1048576] }, 2] }
      }
    },
    { $sort: { count: -1 } }
  ]);
};

module.exports = mongoose.model('File', fileSchema);