import { v2 as cloudinary, type ConfigOptions } from 'cloudinary';
import { getEnv, cloudinaryConfigured } from './env.js';

let configured = false;

export function getCloudinary() {
  if (!cloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured');
  }
  if (!configured) {
    const config: ConfigOptions = {
      cloud_name: getEnv().CLOUDINARY_CLOUD_NAME,
      api_key: getEnv().CLOUDINARY_API_KEY,
      api_secret: getEnv().CLOUDINARY_API_SECRET,
      secure: true,
    };
    cloudinary.config(config);
    configured = true;
  }
  return cloudinary;
}
