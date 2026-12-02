// Konfigurasi AI Service. API key Gemini hanya ada di sini (dibaca dari .env)
// dan tidak pernah dikirim ke client mana pun.
require('dotenv').config({ quiet: true });

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  // Default hanya mendengarkan localhost: service ini internal, bukan publik.
  host: process.env.HOST || '127.0.0.1',
  port: toInt(process.env.PORT, 4000),
  internalApiKey: (process.env.INTERNAL_API_KEY || '').trim(),
  gemini: {
    apiKey: (process.env.GEMINI_API_KEY || '').trim(),
    // gemini-2.5-flash sudah tidak tersedia untuk API key baru (Google
    // membalas 404); default memakai model pengganti yang disarankan Google.
    model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
    baseUrl: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
    timeoutMs: toInt(process.env.GEMINI_TIMEOUT_MS, 8000),
    maxOutputTokens: toInt(process.env.GEMINI_MAX_OUTPUT_TOKENS, 1024),
  },
};

/** Daftar masalah konfigurasi (kosong = valid). Nilai secret tidak pernah ikut. */
function configErrors() {
  const errors = [];
  if (config.internalApiKey.length < 32) {
    errors.push('INTERNAL_API_KEY wajib minimal 32 karakter dan harus SAMA dengan AI_SERVICE_KEY di backend-utama/.env.');
  }
  if (!config.gemini.apiKey) {
    errors.push('GEMINI_API_KEY kosong — isi di backend-ai/.env (buat di Google AI Studio).');
  } else if (/^["']|["']$|\s/.test(config.gemini.apiKey)) {
    errors.push('GEMINI_API_KEY mengandung tanda kutip/spasi — tulis tanpa kutip: GEMINI_API_KEY=xxxx');
  }
  if (!/^[a-z0-9.\-]+$/i.test(config.gemini.model)) errors.push('GEMINI_MODEL tidak valid.');
  return errors;
}

function validateConfig() {
  const errors = configErrors();
  if (errors.length) throw new Error(`Konfigurasi tidak valid:\n- ${errors.join('\n- ')}`);
}

module.exports = { config, validateConfig, configErrors };
