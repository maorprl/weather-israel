# IMS integration — phase 1

Official catalog: https://ims.gov.il/he/CurrentDataXML
Official RSS catalog: https://ims.gov.il/he/RSS_ForecastAlerts
Terms: https://ims.gov.il/he/termOfuse

The catalog confirms XML downloads, subject to terms. Actual direct paths are candidates, not verified endpoints. The diagnostic API fetches only allowlisted whole files, rejects redirects, limits response size and time, caches metadata for ten minutes, and never displays unverified weather values.

Diagnostic routes: /api/ims?feed=forecast, observations, national, hourly (one feed per request).

Acceptance: verify actual HTTP response and complete XML structure; verify encoding, schema and source timestamps against documentation; review usage terms; only then implement weather parsing and UI. RSS paths remain unresolved. No absence-of-warning inference.
