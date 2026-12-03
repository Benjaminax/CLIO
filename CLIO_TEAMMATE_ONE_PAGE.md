# CLIO - One-Page Team Overview

## What is CLIO?

CLIO is a digital reading and study workspace. It helps people keep their books and documents together, read and annotate them, and turn what they read into useful study materials.

## What can a user do?

- **Build a library:** Import supported books and documents, then search, filter, favorite, tag, and organize them into collections.
- **Read and remember:** Open documents, track progress, add notes, bookmarks, and highlights, and review reading activity.
- **Study with AI:** Ask questions about library content, generate summaries and flashcards, and organize ideas in mind maps or a knowledge graph.
- **Work with research:** Check citation details against Crossref, work with LaTeX manuscripts, and use PDF and file-conversion tools.
- **Personalize the workspace:** Adjust reading preferences, account details, and the backend connection in Settings.

## How it works

CLIO has a React web/mobile interface and a Python FastAPI backend. The backend uses MongoDB for account and workspace data, handles document uploads and text extraction, and calls configured services such as Gemini for AI responses. The interface sends a user's signed-in requests to the backend; the backend returns data and AI answers for the app to display.

**In one flow:** import a document -> extract its text -> save it to the user's library -> ask a question -> receive an answer grounded in the available text, with source references when available.

## What teammates should know

- A running backend and reachable MongoDB are needed for cloud library, account, and AI features.
- AI credentials must stay on the backend, not in the frontend or a user's browser storage.
- The app can open in a device-only/local workspace when disconnected. That mode is useful for some local activity, but it is not a signed-in backend account and does not provide connected AI chat.
- The `/health` endpoint checks backend/database availability. Users still need to register or sign in to access private account routes.
- Android emulators typically reach the development computer at `10.0.2.2:8000`; physical phones need the computer's LAN IP and network/firewall access.
- Some tools depend on file support or external services. Treat prototype screens and unverified integrations accordingly.

## Short pitch

> CLIO helps readers move from collecting documents to understanding and remembering them - all in one place.
