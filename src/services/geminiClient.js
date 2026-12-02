// Klien REST Google Gemini (generateContent).
// API key dikirim lewat header `x-goog-api-key`, bukan query string, agar
// tidak tercatat di log URL/proxy.
const { AiError } = require('../errors');

/** Pesan error Google untuk log: dipotong & API key disensor. */
function ringkasError(body, apiKey) {
  const err = body && body.error;
  if (!err) return '';
  const reasons = (Array.isArray(err.details) ? err.details : []).map((d) => d && d.reason).filter(Boolean);
  let pesan = String(err.message || '').replace(/\s+/g, ' ').slice(0, 200);
  if (apiKey) pesan = pesan.split(apiKey).join('<GEMINI_API_KEY>');
  pesan = pesan.replace(/(key=)[^&\s]+/gi, '$1<disensor>');
  return [err.status, reasons.join(','), pesan].filter(Boolean).join(' | ');
}

/** Penjelasan penyebab yang mudah dipahami untuk log konfigurasi. */
function penyebab(status, body, model) {
  const google = (body && body.error && body.error.status) || '';
  const reasons = JSON.stringify((body && body.error && body.error.details) || []);
  if (status === 404) return `model "${model}" tidak tersedia untuk API key ini — ganti GEMINI_MODEL (lihat README).`;
  if (/API_KEY_INVALID|API_KEY/.test(reasons) || (status === 400 && /key/i.test(JSON.stringify(body || {})))) {
    return 'GEMINI_API_KEY tidak valid — buat key baru di Google AI Studio lalu isi di .env backend-ai.';
  }
  if (status === 401 || status === 403 || google === 'PERMISSION_DENIED') {
    return 'GEMINI_API_KEY tidak punya akses ke Gemini API (key dicabut / API belum diaktifkan / dibatasi).';
  }
  return 'request ke Gemini ditolak (periksa GEMINI_MODEL & parameter).';
}

function createGeminiClient({ apiKey, model, baseUrl, timeoutMs, maxOutputTokens }, { fetchImpl = fetch } = {}) {
  async function generate({ systemInstruction, prompt, temperature = 0.7, responseMimeType }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature, maxOutputTokens, ...(responseMimeType ? { responseMimeType } : {}) },
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new AiError(504, 'AI_TIMEOUT', 'Layanan AI tidak merespons tepat waktu.', `Gemini tidak merespons dalam ${timeoutMs} ms (model ${model}).`);
      }
      throw new AiError(503, 'AI_UNAVAILABLE', 'Layanan AI tidak dapat dihubungi.', `Gagal menghubungi Gemini: ${error.code || error.name}.`);
    } finally {
      clearTimeout(timer);
    }

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const ringkas = `Gemini HTTP ${response.status}${ringkasError(body, apiKey) ? ` (${ringkasError(body, apiKey)})` : ''}`;
      if (response.status === 429) throw new AiError(503, 'AI_RATE_LIMITED', 'Kuota layanan AI sedang penuh.', ringkas);
      if (response.status >= 500) throw new AiError(503, 'AI_UNAVAILABLE', 'Layanan AI sedang gangguan.', ringkas);
      // 400/401/403/404: API key / model salah — masalah konfigurasi server.
      throw new AiError(
        502,
        'AI_CONFIG_ERROR',
        'Layanan AI belum dikonfigurasi dengan benar.',
        `${penyebab(response.status, body, model)} [${ringkas}]`,
      );
    }

    if (body && body.promptFeedback && body.promptFeedback.blockReason) {
      throw new AiError(422, 'AI_BLOCKED', 'Permintaan ditolak oleh filter keamanan AI.');
    }
    const candidate = body && Array.isArray(body.candidates) ? body.candidates[0] : null;
    const text =
      candidate && candidate.content && Array.isArray(candidate.content.parts)
        ? candidate.content.parts.map((part) => part.text || '').join('').trim()
        : '';
    if (!text) {
      const reason = candidate && candidate.finishReason;
      if (reason === 'SAFETY') throw new AiError(422, 'AI_BLOCKED', 'Jawaban AI diblokir filter keamanan.');
      throw new AiError(502, 'AI_EMPTY_RESPONSE', 'Layanan AI tidak memberikan jawaban.', `Jawaban Gemini kosong (finishReason ${reason || '-'}, model ${model}).`);
    }
    return { text, model, finishReason: candidate.finishReason || null };
  }

  /**
   * Cek konfigurasi saat start: request generateContent sangat kecil.
   * (models.get saja tidak cukup: model bisa "ada" tetapi tidak boleh dipakai.)
   * @returns {Promise<{ ok: true } | { ok: false, code: string, detail: string }>}
   */
  async function check() {
    try {
      await generate({ systemInstruction: 'Jawab singkat.', prompt: 'Balas dengan kata: ok', temperature: 0 });
      return { ok: true };
    } catch (error) {
      if (error instanceof AiError) return { ok: false, code: error.code, detail: error.detail || error.message };
      return { ok: false, code: 'INTERNAL_ERROR', detail: error.message };
    }
  }

  return { generate, check, model };
}

module.exports = { createGeminiClient, ringkasError };
