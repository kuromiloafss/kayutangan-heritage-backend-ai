// Error terkontrol AI Service. Detail dari Gemini tidak diteruskan ke pemanggil.
class AiError extends Error {
  /**
   * @param {string} [detail] keterangan teknis untuk LOG server saja (tanpa
   *   API key); tidak pernah dikirim di response.
   */
  constructor(status, code, message, detail) {
    super(message);
    this.name = 'AiError';
    this.status = status;
    this.code = code;
    this.detail = detail || '';
  }
}

module.exports = { AiError };
