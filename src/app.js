const express = require('express');
const helmet = require('helmet');
const { z } = require('zod');
const internalAuth = require('./middleware/internalAuth');
const { AiError } = require('./errors');
const { suggestRoute } = require('./services/routeSuggestion');
const { recommendNearby } = require('./services/nearbyRecommendation');

const teks = (max) => z.string().trim().min(1).max(max);

const routeSuggestionSchema = z.object({
  nama_tempat: teks(100),
  kategori: teks(50).default('Wisata'),
  jarak: teks(20).default('50m'),
  daftar_tempat: z.array(teks(100)).max(30).default([]),
});

const nearbySchema = z.object({
  preferensi: z.string().trim().max(200).optional(),
  kandidat: z
    .array(
      z.object({
        id: z.number().int().positive(),
        nama: teks(100),
        kategori: teks(50),
        jarak_meter: z.number().int().min(0).max(100000),
        status: z.enum(['buka', 'akan_tutup', 'tutup', 'tidak_diketahui']),
        keterangan_status: z.string().max(120).default(''),
        rating: z.number().min(0).max(5).nullable().default(null),
        deskripsi: z.string().max(300).default(''),
      }),
    )
    .max(15),
});

const fail = (res, status, code, message) => res.status(status).json({ success: false, message, error: { code } });

const ENDPOINTS = [
  { method: 'GET', path: '/health', auth: false, keterangan: 'Status AI Service' },
  { method: 'POST', path: '/v1/nearby-recommendation', auth: true, keterangan: 'Rekomendasi tempat terdekat (dipanggil Backend Utama)' },
  { method: 'POST', path: '/v1/route-suggestion', auth: true, keterangan: 'Saran langkah rute (dipanggil Backend Utama)' },
];

/**
 * @param {{
 *   internalApiKey: string,
 *   gemini: { generate: Function, model?: string },
 *   logger?: Console,
 *   status?: () => { gemini_api_key_terisi: boolean, gemini_siap: boolean | null, gemini_error?: string | null },
 * }} deps
 */
function createApp({ internalApiKey, gemini, logger = console, status = () => ({}) }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '20kb' }));

  // Info service saat dibuka dari browser (bukan endpoint rekomendasi).
  app.get('/', (_req, res) =>
    res.json({
      success: true,
      message: 'Kayutangan AI Service berjalan. Service internal: endpoint /v1 hanya untuk Backend Utama (header X-Internal-Key).',
      data: { service: 'kayutangan-backend-ai', endpoints: ENDPOINTS },
    }),
  );

  // Status service + konfigurasi Gemini (tanpa nilai API key).
  app.get('/health', (_req, res) =>
    res.json({
      success: true,
      message: 'OK',
      data: { status: 'up', model: gemini.model || null, ...status() },
    }),
  );

  // Endpoint AI hanya menerima POST: beri pesan jelas bila dibuka via browser.
  for (const { path, method } of ENDPOINTS.filter((e) => e.method === 'POST')) {
    app.all(path, (req, res, next) => {
      if (req.method === method) return next();
      res.set('Allow', method);
      return fail(res, 405, 'METHOD_NOT_ALLOWED', `Gunakan ${method} ${path} dengan header X-Internal-Key.`);
    });
  }

  const v1 = express.Router();
  v1.use(internalAuth(internalApiKey));

  v1.post('/route-suggestion', async (req, res) => {
    const parsed = routeSuggestionSchema.safeParse(req.body ?? {});
    if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', 'Input tidak valid.');
    const data = await suggestRoute(gemini, parsed.data);
    return res.json({ success: true, message: 'OK', data });
  });

  v1.post('/nearby-recommendation', async (req, res) => {
    const parsed = nearbySchema.safeParse(req.body ?? {});
    if (!parsed.success) return fail(res, 400, 'VALIDATION_ERROR', 'Input tidak valid.');
    const data = await recommendNearby(gemini, parsed.data);
    return res.json({ success: true, message: 'OK', data });
  });

  app.use('/v1', v1);
  app.use((_req, res) => fail(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof AiError) {
      logger.warn(`[ai] ${req.method} ${req.path} ${err.code}${err.detail ? ` — ${err.detail}` : ''}`);
      return fail(res, err.status, err.code, err.message);
    }
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'VALIDATION_ERROR', 'Format JSON tidak valid.');
    if (err.type === 'entity.too.large') return fail(res, 413, 'VALIDATION_ERROR', 'Ukuran data terlalu besar.');
    logger.error(`[ai] ${req.path} error tak terduga`, err && err.message);
    return fail(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada AI Service.');
  });

  return app;
}

module.exports = { createApp };
