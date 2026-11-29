const { config, validateConfig } = require('./config');

validateConfig();

const { createApp } = require('./app');
const { createGeminiClient } = require('./services/geminiClient');

const app = createApp({
  internalApiKey: config.internalApiKey,
  gemini: createGeminiClient(config.gemini),
});

app.listen(config.port, config.host, () => {
  console.log(`AI Service berjalan di http://${config.host}:${config.port} (model ${config.gemini.model})`);
});
