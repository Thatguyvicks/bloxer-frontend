/**
 * Test environment overrides.
 *
 * This file runs before each test module is imported. dotenv does not override
 * existing variables, so these values win over backend/.env.
 */
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.MONGODB_URI_TEST ?? 'mongodb://127.0.0.1:27017/bloxer-test';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-24-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-that-is-at-least-24-chars';
process.env.GAME_SERVER_SECRET = 'test-game-server-secret';
process.env.GAME_SERVER_URL = 'http://127.0.0.1:1';
process.env.GAME_SERVER_PUBLIC_URL = 'http://127.0.0.1:1';
process.env.PAYSTACK_SECRET_KEY = 'sk_test_bloxer_dummy';
process.env.PAYSTACK_WEBHOOK_SECRET = '';
process.env.PAYSTACK_PUBLIC_KEY = '';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.GEMINI_MODEL = 'gemini-test-model';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';
process.env.REDIS_URL = '';
process.env.ADMIN_EMAILS = '';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.BACKEND_URL = 'http://localhost:5000';
