const Joi = require('joi');

// File metadata validation schema
const fileMetadataSchema = Joi.object({
  description: Joi.string().max(500).optional(),
  tags: Joi.string().optional(), // Comma-separated string
  isPublic: Joi.boolean().optional(),
  expiresIn: Joi.number().min(1).max(365).optional() // Days
});

// Base64 upload validation schema
const base64UploadSchema = Joi.object({
  base64Data: Joi.string().required().messages({
    'any.required': 'base64Data is required'
  }),
  filename: Joi.string().min(1).max(255).required().messages({
    'string.min': 'Filename cannot be empty',
    'string.max': 'Filename cannot exceed 255 characters',
    'any.required': 'Filename is required'
  }),
  mimetype: Joi.string().required().messages({
    'any.required': 'MIME type is required'
  }),
  description: Joi.string().max(500).optional(),
  tags: Joi.string().optional(),
  isPublic: Joi.boolean().optional()
});

// Auth validation schemas
const registerSchema = Joi.object({
  name: Joi.string().min(2).max(50).required().messages({
    'string.min': 'Name must be at least 2 characters',
    'string.max': 'Name cannot exceed 50 characters',
    'any.required': 'Name is required'
  }),
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required'
  }),
  password: Joi.string().min(6).required().messages({
    'string.min': 'Password must be at least 6 characters',
    'any.required': 'Password is required'
  }),
  role: Joi.string().valid('admin', 'user').optional(),
  storageQuota: Joi.number().min(0).optional().messages({
    'number.min': 'Storage quota cannot be negative'
  })
});

const loginSchema = Joi.object({
  email: Joi.string().email().required().messages({
    'string.email': 'Please provide a valid email address',
    'any.required': 'Email is required'
  }),
  password: Joi.string().required().messages({
    'any.required': 'Password is required'
  })
});

// Validation middleware functions
const validateFileMetadata = (req, res, next) => {
  const { error } = fileMetadataSchema.validate(req.body, { abortEarly: false });
  
  if (error) {
    const errors = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
    }));
    
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors
    });
  }
  
  next();
};

const validateBase64Upload = (req, res, next) => {
  const { error } = base64UploadSchema.validate(req.body, { abortEarly: false });
  
  if (error) {
    const errors = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
    }));
    
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors
    });
  }
  
  // Additional validation for base64 data
  const { base64Data } = req.body;
  
  // Remove data URL prefix if present
  const base64String = base64Data.replace(/^data:[^;]+;base64,/, '');
  
  // Check if it's valid base64
  const base64Regex = /^[A-Za-z0-9+/]*={0,2}$/;
  if (!base64Regex.test(base64String)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid base64 data format'
    });
  }
  
  // Check file size (base64 is ~33% larger than original)
  const estimatedSize = (base64String.length * 3) / 4;
  const maxSize = 100 * 1024 * 1024; // 100MB
  
  if (estimatedSize > maxSize) {
    return res.status(400).json({
      success: false,
      message: 'File too large',
      error: `Estimated file size (${Math.round(estimatedSize / 1024 / 1024)}MB) exceeds 100MB limit`
    });
  }
  
  next();
};

const validateRegister = (req, res, next) => {
  const { error } = registerSchema.validate(req.body, { abortEarly: false });
  
  if (error) {
    const errors = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
    }));
    
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors
    });
  }
  
  next();
};

const validateLogin = (req, res, next) => {
  const { error } = loginSchema.validate(req.body, { abortEarly: false });
  
  if (error) {
    const errors = error.details.map(detail => ({
      field: detail.path.join('.'),
      message: detail.message
    }));
    
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors
    });
  }
  
  next();
};

module.exports = {
  validateFileMetadata,
  validateBase64Upload,
  validateRegister,
  validateLogin
};