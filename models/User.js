const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    minlength: [2, 'Name must be at least 2 characters'],
    maxlength: [50, 'Name cannot exceed 50 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false
  },
  role: {
    type: String,
    enum: ['admin', 'user'],
    default: 'user'
  },
  storageQuota: {
    type: Number,
    default: 1073741824, // 1GB in bytes
    min: [0, 'Storage quota cannot be negative']
  },
  storageUsed: {
    type: Number,
    default: 0,
    min: [0, 'Storage used cannot be negative']
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for storage usage percentage
userSchema.virtual('storageUsagePercent').get(function() {
  if (this.storageQuota === 0) return 0;
  return Math.round((this.storageUsed / this.storageQuota) * 100);
});

// Virtual for remaining storage
userSchema.virtual('storageRemaining').get(function() {
  return Math.max(0, this.storageQuota - this.storageUsed);
});

// Virtual for human readable storage quota
userSchema.virtual('humanStorageQuota').get(function() {
  const bytes = this.storageQuota;
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
});

// Virtual for human readable storage used
userSchema.virtual('humanStorageUsed').get(function() {
  const bytes = this.storageUsed;
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
});

// Pre-save middleware to hash password
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Method to compare password
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Method to check if user has enough storage
userSchema.methods.hasEnoughStorage = function(fileSize) {
  return (this.storageUsed + fileSize) <= this.storageQuota;
};

// Method to update storage usage
userSchema.methods.updateStorageUsage = function(sizeChange) {
  this.storageUsed = Math.max(0, this.storageUsed + sizeChange);
  return this.save({ validateBeforeSave: false });
};

// Method to update last login
userSchema.methods.updateLastLogin = function() {
  this.lastLogin = new Date();
  return this.save({ validateBeforeSave: false });
};

module.exports = mongoose.model('User', userSchema);