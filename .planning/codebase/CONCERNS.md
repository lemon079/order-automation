# Concerns

- **Driver App Migration**: The driver app is currently built using Expo (`package.json` contains `expo`, `react-native`). The user intends to use Capacitor instead. A migration or rewrite is needed.
- **Twilio Voice Audio**: Ensuring fast feedback latency when passing audio buffers from Twilio to Gemini 2.5 Flash and back to TTS.
