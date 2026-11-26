# Datix AI portfolio (from github.com/datixai, checked 2026-11-25)

Source of truth for what the agents may say we have built. Client projects are described without client names. Only items marked **public** may be named in posts; client items are used as anonymous examples ("a booking site for a guest house").

Main focus (2025-2026): **AI products, computer vision, edge AI / IoT / embedded systems, local LLM and desktop AI apps, and full websites and portals.** Data analysis and dashboards are an older, secondary service (2024 learning repos), not the main pitch.

## AI products and computer vision
- **SecretEye** (public): home security AI that detects weapons, violence and unknown faces and sends instant SOS alerts to a control centre (mobile app + admin web).
- **FIRO** (public, research paper): wildfire detection with thermal and RGB cameras and optimised deep learning (EfficientNet, MobileViT) on a Raspberry Pi, alerts to a dashboard and WhatsApp, no cloud needed, 97.5% accuracy.
- **Fisicora / AI Fitness Tracker** (public): AI assistant for physique coaches: transcribes check-ins, writes client summaries, drafts meal and training plans, handles reminders.
- **MindPlay** (public): detects stress level (low, medium, high) from gameplay and facial features in a browser game.
- **Camera visual search** (client, US hobby retailer): point a phone at a product and find it in an 838-item catalog; retrieval with OpenCLIP, new items added without retraining; deployed with Flask, Docker and Replicate.
- **fillfinder** (public): detects closed areas in embroidery designs (DST/PES), auto-generates fills and stitch-ready shapes.
- **JobPilot** (public): generates tailored CVs and cover letters for job applications with an LLM and FastAPI.
- **AI Tutor for Kids** (with XactGen): 3D animated LLM teacher, voice pronunciation practice, English, Urdu and Arabic.

## Edge AI, IoT and embedded
- **Drone Metropolis** (own project): autonomous indoor drone fleet that patrols a model city and lands precisely on rooftop pads without GPS.
- **Wireless airflow system** (client, US HVAC contractor): ESP32 sensor nodes, LoRa mesh (Meshtastic) and a FastAPI gateway; live CFM readings for a whole building in any browser.
- **Model train collision prevention** (public): ESP32 IR sensors, OpenCV and YOLO on a Raspberry Pi 5; stops and restarts trains over Bluetooth LE.
- **Raspberry Pi thermal card printer** (public): offline card database, Flask dashboard, prints in under five seconds.

## Local LLM and desktop apps
- **XAI Desktop** (own product): Windows AI assistant running only on local models (Ollama): chat, files, tools, MCP connectors, project knowledge (answers from your own documents and folders).
- **Datex** (own product): LaTeX writing studio for Windows with built-in TeX engine, PDF viewer, AI writing help, Word export and live co-editing.
- **TeamX** (own product): this multi-agent growth team.
- **TypeX** (own product): offline typing tutor with 49 guided lessons and games.
- **WhatsApp review sender** (client, hospitality): Windows app that sends daily review requests to guests from Excel.

## Websites, platforms and portals
- Government and institutional portals (clients): regional government portal, prime minister office portal, forestry department site, public jobs portal with eligibility checks; CMS, admin panels, 2FA and security hardening.
- **UOK MUN** (public, live): conference platform with registration, allocation, live voting and admin (Firebase).
- Business websites (clients): construction group, real estate developer with property search, banquet hall bookings, guest house bookings to WhatsApp, vehicle sales and rentals, cafe ordering, mobile phone shop, electrical appliances store, corporate news site. Mostly Next.js with admin panels and WhatsApp ordering or booking.

## Research
- **q-ROFD**: q-rung orthopair fuzzy dominance for multi-objective optimisation under noisy evaluations (NSGA-II/III), with a solar home application.
- **FIRO research paper** and conference papers.
