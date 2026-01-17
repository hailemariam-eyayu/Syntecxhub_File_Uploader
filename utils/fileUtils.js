const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

/**
 * Generate file checksum (MD5 hash)
 * @param {string} filePath - Path to the file
 * @returns {Promise<string>} - MD5 hash of the file
 */
async function generateChecksum(filePath) {
  try {
    const fileBuffer = await fs.readFile(filePath);
    return crypto.createHash('md5').update(fileBuffer).digest('hex');
  } catch (error) {
    console.error('Error generating checksum:', error);
    return null;
  }
}

/**
 * Get file metadata including dimensions for images
 * @param {string} filePath - Path to the file
 * @returns {Promise<Object>} - File metadata object
 */
async function getFileMetadata(filePath) {
  try {
    const stats = await fs.stat(filePath);
    const checksum = await generateChecksum(filePath);
    
    const metadata = {
      checksum,
      size: stats.size,
      created: stats.birthtime,
      modified: stats.mtime
    };

    // Get image dimensions if it's an image file
    const ext = path.extname(filePath).toLowerCase();
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tiff', '.tif'];
    
    if (imageExtensions.includes(ext)) {
      try {
        const imageInfo = await sharp(filePath).metadata();
        metadata.width = imageInfo.width;
        metadata.height = imageInfo.height;
        metadata.format = imageInfo.format;
        metadata.channels = imageInfo.channels;
        metadata.hasAlpha = imageInfo.hasAlpha;
        metadata.colorSpace = imageInfo.space;
        
        if (imageInfo.density) {
          metadata.density = imageInfo.density;
        }
      } catch (imageError) {
        console.warn('Failed to get image metadata:', imageError.message);
      }
    }

    return metadata;
  } catch (error) {
    console.error('Error getting file metadata:', error);
    return { checksum: null };
  }
}

/**
 * Generate thumbnail for image files
 * @param {string} imagePath - Path to the original image
 * @param {string} originalFilename - Original filename
 * @returns {Promise<string>} - Path to the generated thumbnail
 */
async function generateThumbnail(imagePath, originalFilename) {
  try {
    const thumbnailsDir = path.join('uploads', 'thumbnails');
    
    // Create thumbnails directory if it doesn't exist
    try {
      await fs.access(thumbnailsDir);
    } catch {
      await fs.mkdir(thumbnailsDir, { recursive: true });
    }

    const ext = path.extname(originalFilename);
    const baseName = path.basename(originalFilename, ext);
    const thumbnailFilename = `thumb_${baseName}_${Date.now()}.webp`;
    const thumbnailPath = path.join(thumbnailsDir, thumbnailFilename);

    // Generate thumbnail using Sharp
    await sharp(imagePath)
      .resize(300, 300, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 80 })
      .toFile(thumbnailPath);

    return thumbnailPath;
  } catch (error) {
    console.error('Error generating thumbnail:', error);
    throw new Error(`Failed to generate thumbnail: ${error.message}`);
  }
}

/**
 * Validate file type based on file signature (magic numbers)
 * @param {string} filePath - Path to the file
 * @returns {Promise<Object>} - Validation result with detected type
 */
async function validateFileSignature(filePath) {
  try {
    const buffer = await fs.readFile(filePath, { start: 0, end: 20 });
    const hex = buffer.toString('hex').toUpperCase();

    // Common file signatures
    const signatures = {
      'FFD8FF': { type: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
      '89504E47': { type: 'image/png', extensions: ['.png'] },
      '47494638': { type: 'image/gif', extensions: ['.gif'] },
      '52494646': { type: 'image/webp', extensions: ['.webp'] }, // RIFF (WebP container)
      '424D': { type: 'image/bmp', extensions: ['.bmp'] },
      '25504446': { type: 'application/pdf', extensions: ['.pdf'] },
      '504B0304': { type: 'application/zip', extensions: ['.zip', '.docx', '.xlsx', '.pptx'] },
      '504B0506': { type: 'application/zip', extensions: ['.zip'] },
      '504B0708': { type: 'application/zip', extensions: ['.zip'] },
      'D0CF11E0': { type: 'application/msoffice', extensions: ['.doc', '.xls', '.ppt'] },
      '377ABCAF271C': { type: 'application/x-7z-compressed', extensions: ['.7z'] },
      '1F8B08': { type: 'application/gzip', extensions: ['.gz'] },
      '526172211A07': { type: 'application/x-rar-compressed', extensions: ['.rar'] }
    };

    // Check for matches
    for (const [signature, info] of Object.entries(signatures)) {
      if (hex.startsWith(signature)) {
        return {
          isValid: true,
          detectedType: info.type,
          supportedExtensions: info.extensions
        };
      }
    }

    // If no signature matches, check if it's a text file
    const textBuffer = buffer.slice(0, 10);
    const isText = textBuffer.every(byte => 
      (byte >= 32 && byte <= 126) || // Printable ASCII
      byte === 9 || byte === 10 || byte === 13 // Tab, LF, CR
    );

    if (isText) {
      return {
        isValid: true,
        detectedType: 'text/plain',
        supportedExtensions: ['.txt']
      };
    }

    return {
      isValid: false,
      detectedType: 'unknown',
      supportedExtensions: []
    };
  } catch (error) {
    console.error('Error validating file signature:', error);
    return {
      isValid: false,
      detectedType: 'unknown',
      supportedExtensions: [],
      error: error.message
    };
  }
}

/**
 * Clean up temporary files
 * @param {string} filePath - Path to the file to delete
 */
async function cleanupFile(filePath) {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    console.warn(`Failed to cleanup file ${filePath}:`, error.message);
  }
}

/**
 * Get human readable file size
 * @param {number} bytes - File size in bytes
 * @returns {string} - Human readable size
 */
function getHumanFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Check if file is an image
 * @param {string} mimetype - MIME type of the file
 * @returns {boolean} - True if file is an image
 */
function isImageFile(mimetype) {
  return mimetype && mimetype.startsWith('image/');
}

/**
 * Check if file is a video
 * @param {string} mimetype - MIME type of the file
 * @returns {boolean} - True if file is a video
 */
function isVideoFile(mimetype) {
  return mimetype && mimetype.startsWith('video/');
}

/**
 * Check if file is an audio file
 * @param {string} mimetype - MIME type of the file
 * @returns {boolean} - True if file is an audio file
 */
function isAudioFile(mimetype) {
  return mimetype && mimetype.startsWith('audio/');
}

/**
 * Get file category based on MIME type
 * @param {string} mimetype - MIME type of the file
 * @returns {string} - File category
 */
function getFileCategory(mimetype) {
  if (!mimetype) return 'other';
  
  const type = mimetype.toLowerCase();
  
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type.includes('pdf') || type.includes('document') || 
      type.includes('text') || type.includes('spreadsheet') ||
      type.includes('presentation')) return 'document';
  if (type.includes('zip') || type.includes('rar') || 
      type.includes('tar') || type.includes('gzip')) return 'archive';
  
  return 'other';
}

module.exports = {
  generateChecksum,
  getFileMetadata,
  generateThumbnail,
  validateFileSignature,
  cleanupFile,
  getHumanFileSize,
  isImageFile,
  isVideoFile,
  isAudioFile,
  getFileCategory
};