# SAMORA — Your Life. In Sync.

**Personal Intelligence & Productivity Platform · AI Edition**  
Created by **Sammy**

Upgraded on top of the existing Monthly Tracker PWA — preserving all existing data, local storage keys, offline functionality, and deployment URL.

## Key Features
- **SAMORA AI (100% Local Rule-Driven Engine — `samora-ai.js`)**
  - **AI Personal Coach**: Sync Score, weekly performance, personalised tips & 7-day plan
  - **AI Expense Intelligence**: daily/weekly/monthly spend, category caps, explainable month-end projections
  - **AI Habit Intelligence**: consistency %, streaks, missed habits & improvement tips
  - **Ask SAMORA**: interactive Q&A over live local data in **English, Tanglish & Tamil**
  - **Monthly Intelligence Report**: executive summary with print / Save PDF support
- **Existing Core Modules (100% Preserved)**: Overview + Monthly Calendar, Habits Grid, Expenses & Quick Expense Podu, Goals Tracker, Daily Updates & Journal, Built-in Safe Calculator (no `eval()`), Local Multi-Profiles, JSON/CSV Backup & Import, 3-Language Switcher, Offline PWA.
- **Privacy Guarantee**: Zero external AI APIs, zero API keys, zero data transmitted externally. All analysis runs read-only in your browser on isolated per-profile `localStorage`.

## Local Run Instructions
```bash
cd monthly-tracker
python3 -m http.server 8080
```
Open `http://localhost:8080` in your browser.

## Live URL
https://samabishake-02.github.io/monthly-tracker/

*Third-party attribution: Styling utilities powered by Tailwind CSS (bundled locally in `vendor/tailwindcss.min.js`).*
