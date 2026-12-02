const { config, configErrors } = require('./config');

// Konfigurasi salah -> berhenti dengan pesan jelas (tanpa mencetak nilai secret).
const errors = configErrors();
if (errors.length) {
  console.error(`[ai] KONFIGURASI TIDAK VALID (backend-ai/.env):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}

const { createApp } = require('./app');
const { createGeminiClient } = require('./services/geminiClient');

const gemini = createGeminiClient(config.gemini);

// Status Gemini untuk GET /health (diisi oleh cek saat start).
const state = { gemini_siap: null, gemini_error: null };

const app = createApp({
  internalApiKey: config.internalApiKey,
  gemini,
  status: () => ({ gemini_api_key_terisi: Boolean(config.gemini.apiKey), ...state }),
});

app.listen(config.port, config.host, async () => {
  console.log(`AI Service berjalan di http://${config.host}:${config.port} (model ${config.gemini.model})`);
  // Cek konfigurasi Gemini sekali (request sangat kecil) agar kesalahan API
  // key / model langsung terlihat di terminal, bukan saat pengguna meminta.
  if (process.env.AI_SKIP_STARTUP_CHECK === '1') return;
  const hasil = await gemini.check();
  if (hasil.ok) {
    state.gemini_siap = true;
    console.log(`[ai] Gemini siap (model ${config.gemini.model}).`);
  } else {
    state.gemini_siap = false;
    state.gemini_error = hasil.code;
    console.error(`[ai] Gemini BELUM SIAP: ${hasil.code} — ${hasil.detail}`);
  }
});
