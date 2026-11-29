// Error terkontrol AI Service. Detail dari Gemini tidak diteruskan ke pemanggil.
class AiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AiError';
    this.status = status;
    this.code = code;
  }
}

module.exports = { AiError };
