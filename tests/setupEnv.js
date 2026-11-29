// Test tidak pernah memakai key asli dari .env.
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.INTERNAL_API_KEY = 'i'.repeat(40);
