# Reliability and deployment

Run `npm test`, `npm run test:animation-import`, `npm run test:regression-browser`, and `npm run build`.
The browser regression suite starts its own local Vite server and mocks provider requests.

After building, run `npm start`. The independent Node server serves `dist` and `/api/hybrid/*`.
It reads `.env.local` if present, or environment variables. Default binding is loopback.
To expose it, set `HOST`, `APP_USERNAME`, and a strong `APP_PASSWORD`, and place it behind an HTTPS reverse proxy.
Basic authentication must only cross a trusted local connection or HTTPS. Do not use Vite dev/preview as the public deployment.
For development tunnels, explicitly list hostnames in `ALLOWED_HOSTS`, separated by commas.

## Sign data

Custom dictionary keys are namespaced by `asl:` or `vsl:`. Legacy exported entries are migrated on load/import.
Imports are validated atomically; storage failures are surfaced and rolled back.
All current gestures are illustrative and unverified, including procedural suggestions.
Language-specific entries can be authored independently; shared demo clips are not evidence of ASL/VSL equivalence.
Before marking a sign verified, record its reference, regional variant, reviewer, and review date and validate it with sign-language users.
Numbers currently use spelled digit names, not certified numeric signs. Local grammar remains a limited heuristic, not a general-purpose translator.

## ESP32 TLS

The public trust anchor is included in `testmic/groq_ca.h` (GlobalSign ECC Root CA R4), obtained from a successfully validated TLS chain for api.groq.com during this change. Firmware synchronizes time via NTP and waits for a valid clock before uploading.
Firmware now fails closed for Groq uploads when that trust anchor is absent. Obtain the current root from the CA's official distribution and maintain it when the provider changes its chain.
Keep the clock synchronized for certificate validity checks. Validate on the real ESP32 before deployment.
VAD remains active; text-only keyword blocking is disabled because it discarded legitimate speech.
The web filter requires both a high no-speech probability and low log probability before rejecting a matching phrase.

## Validation limits

Native tests use mocked JPEG/SPI components; they do not certify firmware compilation, TLS handshakes, physical microphone operation or signing accuracy.
