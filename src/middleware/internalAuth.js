// Autentikasi antar-service: hanya backend utama yang memegang INTERNAL_API_KEY.
// Perbandingan memakai timingSafeEqual atas hash agar panjang tidak bocor.
const crypto = require('node:crypto');

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

function internalAuth(expectedKey) {
  const expected = digest(expectedKey);
  return (req, res, next) => {
    const provided = req.get('x-internal-key');
    if (!provided || !crypto.timingSafeEqual(digest(provided), expected)) {
      return res.status(401).json({ success: false, message: 'Tidak diizinkan.', error: { code: 'UNAUTHORIZED' } });
    }
    return next();
  };
}

module.exports = internalAuth;
