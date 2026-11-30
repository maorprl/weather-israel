# Weather Israel

Hebrew RTL weather application for Israel, free personal use.

Production prototype: https://weather-israel-maorperlov-7582.vercel.app

## Architecture
Static frontend; Open-Meteo forecast, model comparison and air quality; Vercel serverless adapter for IMS public feeds with bounded timeouts and CDN caching. No database or credentials required initially.

## Data quality
Distinguish model estimates from station observations. Display source and observation time separately from retrieval time. Never interpret unavailable warnings as no warnings. No fabricated data.

## Status
Version 0.1 was deployed directly to Vercel. Source retrieval from that deployment was truncated, so any reconstructed frontend must be identified as such. IMS endpoint paths and live responses require verification before enabling official data in the UI. Radar, PWA, and Git-linked deployment remain pending.
