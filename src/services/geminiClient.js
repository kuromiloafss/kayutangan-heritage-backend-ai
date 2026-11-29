// Klien REST Google Gemini (generateContent).
// API key dikirim lewat header `x-goog-api-key`, bukan query string, agar
// tidak tercatat di log URL/proxy.
const { AiError } = require('../errors');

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
      if (error.name === 'AbortError') throw new AiError(504, 'AI_TIMEOUT', 'Layanan AI tidak merespons tepat waktu.');
      throw new AiError(503, 'AI_UNAVAILABLE', 'Layanan AI tidak dapat dihubungi.');
    } finally {
      clearTimeout(timer);
    }

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 429) throw new AiError(503, 'AI_RATE_LIMITED', 'Kuota layanan AI sedang penuh.');
      if (response.status >= 500) throw new AiError(503, 'AI_UNAVAILABLE', 'Layanan AI sedang gangguan.');
      // 400/401/403: biasanya API key / model salah — masalah konfigurasi server.
      throw new AiError(502, 'AI_CONFIG_ERROR', 'Layanan AI belum dikonfigurasi dengan benar.');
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
      throw new AiError(502, 'AI_EMPTY_RESPONSE', 'Layanan AI tidak memberikan jawaban.');
    }
    return { text, model, finishReason: candidate.finishReason || null };
  }

  return { generate };
}

module.exports = { createGeminiClient };
