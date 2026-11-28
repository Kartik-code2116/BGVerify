import mongoose, { Document, Schema } from 'mongoose';

export interface IPortal extends Document {
  name: string;
  category: 'education' | 'employment' | 'identity' | 'criminal' | 'social_media' | 'custom';
  authMethod?: 'credentials' | 'public_search' | 'api_key' | 'interactive_sso';
  loginUrl: string;
  searchUrl: string;
  username: string;
  password?: string;
  email?: string;
  apiKey?: string;
  authNotes?: string;
  organizationId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  isActive: boolean;
  checksCount: number;
  lastTestedAt?: Date;
  testStatus: 'success' | 'failed' | 'untested';
  testError?: string;
  testScreenshot?: string;
  testLogs?: string[];
  isLiveSnapshot?: boolean;
  captureType?: 'live_portal_capture' | 'simulated_fallback';
  createdAt: Date;
  updatedAt: Date;
}

const PortalSchema = new Schema<IPortal>(
  {
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['education', 'employment', 'identity', 'criminal', 'social_media', 'custom'],
      default: 'education',
    },
    authMethod: {
      type: String,
      enum: ['credentials', 'public_search', 'api_key', 'interactive_sso'],
      default: 'credentials',
    },
    loginUrl: { type: String, required: true, trim: true },
    searchUrl: { type: String, required: true, trim: true },
    username: { type: String, required: true, trim: true },
    password: { type: String, default: '' },
    email: { type: String, default: '', trim: true },
    apiKey: { type: String, default: '', trim: true },
    authNotes: { type: String, default: '' },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isActive: { type: Boolean, default: true },
    checksCount: { type: Number, default: 0 },
    lastTestedAt: { type: Date },
    testStatus: {
      type: String,
      enum: ['success', 'failed', 'untested'],
      default: 'untested',
    },
    testError: { type: String, default: '' },
    testScreenshot: { type: String },
    testLogs: [{ type: String }],
    isLiveSnapshot: { type: Boolean, default: false },
    captureType: {
      type: String,
      enum: ['live_portal_capture', 'simulated_fallback'],
      default: 'simulated_fallback',
    },
  },
  { timestamps: true }
);

PortalSchema.index({ organizationId: 1, name: 1 });

export const Portal = mongoose.model<IPortal>('Portal', PortalSchema);
