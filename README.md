<p align="center">
  <img src="assets/banner.svg" alt="QueryLeaf Banner" width="100%" />
</p>

<div align="center">

# 🌿 QueryLeaf

**Smart RAG & PDF Assistant with Page-Aware Vector Search, Inline Citations & AI Study Tools**

<p>
  <a href="https://query-leaf-nine.vercel.app" target="_blank">
    <img src="https://img.shields.io/badge/%F0%9F%9A%80_LIVE_DEMO-QUERY--LEAF--NINE.VERCEL.APP-10b981?style=for-the-badge&logo=vercel&logoColor=white&labelColor=0f172a" alt="Live Demo" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19.3-38bdf8?style=flat-square&logo=react&logoColor=white" alt="React 19.3" />
  <img src="https://img.shields.io/badge/Vite-8.4-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 8.4" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.3" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-5.3-0f172a?style=flat-square&logo=express&logoColor=white" alt="Express 5.3" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas_Vector_Search-10b981?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
  <img src="https://img.shields.io/badge/Google_Gemini-3.5_Flash_Lite-4285f4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Embeddings-768--d_Cosine-059669?style=flat-square" alt="768-d Cosine Embeddings" />
</p>

<p>
  A full-stack MERN + RAG workspace that extracts PDFs page-by-page, indexes normalized 768-dimension semantic vectors in <strong>MongoDB Atlas</strong>, grounds every <strong>Google Gemini</strong> answer to clickable <code>[Page X]</code> citations, and generates interactive summaries, flashcards, and quizzes.
</p>

</div>

---

## 🌿 Overview

**QueryLeaf** turns static PDF documents into an interactive, hallucination-resistant research and study workspace. Instead of feeding entire PDFs blindly into a prompt or losing page context, QueryLeaf extracts text per page, splits content into overlapping boundary-aware chunks (`~600–800` characters), generates L2-normalized **768-dimension** embeddings (`gemini-embedding-001`), and retrieves only the relevant passages for your active document using **MongoDB Atlas `$vectorSearch`**.

Every response is grounded strictly in retrieved excerpts with clickable `[Page X]` citation badges and expandable source cards, alongside a built-in **AI Study Tools** engine for instant revision.

---

## ✨ Key Features

- **📄 Page-Aware PDF Ingestion & SHA-256 Deduplication:** Uses `pdf-parse` with a custom `pagerender` hook to track exact `pageNumber` metadata, guards against scanned/image-only PDFs (`422`), chunks cleanly with `120`-char overlap, and prevents duplicate uploads via SHA-256 file hashing.
- **🔐 Hybrid Guest-First Auth & Session Isolation:** Instant zero-friction guest workspaces via HMAC-signed `httpOnly` session cookies (`7`-day MongoDB TTL auto-cleanup), plus optional Email/Password JWT sign-in that automatically transfers guest PDFs and chats into permanent storage.
- **⚡ Live SSE Streaming & Persistent History:** Streams grounded Gemini answers token-by-token over Server-Sent Events (`/api/chat/ask-stream`) with clickable `[Page X]` citations, and persists full conversations in MongoDB (`conversations`).
- **📊 Per-Owner Usage Quotas:** Enforces configurable document limits (`15` PDFs/owner) and daily Q&A quotas (`30` questions/day) with live sidebar progress tracking.
- **🎓 Cached AI Study Tools Modal:** Generates and caches strict JSON-schema **Summaries**, **3D Flip Flashcards**, and **Scored Quizzes** in MongoDB (`studyartifacts`) across representative pages.
- **🛡️ Production Hardening:** `express-rate-limit` on upload/chat endpoints, `CLIENT_URL` CORS allowlist, security headers (`nosniff`, `DENY`), MIME + `%PDF-` magic-byte checks, and atomic upload rollback on failure.
- **🎨 Emerald / Slate Dark UI:** Responsive React + Tailwind CSS v4 interface with isolated per-document chat histories and study caches.

---

## 🧠 Architecture & RAG Pipeline

```mermaid
flowchart LR
    A["PDF Upload\n(Multer 15 MB)"] --> B["Page-Aware Extraction\n(pdf-parse)"]
    B --> C["Overlapping Chunker\n(~600–800 chars)"]
    C --> D["768-d Embeddings\n(gemini-embedding-001 + L2)"]
    D --> E[("MongoDB Atlas\nqueryleaf.chunks\n(vector_index)")]
    F["User Question"] --> G["Query Embedding\n(RETRIEVAL_QUERY)"]
    G --> E
    E -->|"Top-K Cosine Chunks\n(filtered by documentId)"| H["Gemini Synthesis\n(gemini-3.5-flash-lite)"]
    H --> I["Markdown Answer\n+ Clickable [Page X] Citations"]
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19.3`, Vite `8.4`, Tailwind CSS `4.3`, Axios, Lucide React, `react-markdown` |
| **Backend** | Node.js (ESM), Express `5.3`, Mongoose `9.13`, Multer (`memoryStorage`), `pdf-parse`, `express-rate-limit` |
| **Database** | MongoDB Atlas (`queryleaf` database · `documents` & `chunks` collections + `vector_index`) |
| **AI Models** | `@google/genai` (`gemini-embedding-001` @ `768` dims, `gemini-3.5-flash-lite` w/ model fallback) |

---

## 📁 Project Structure

```text
QueryLeaf/
├── assets/
│   └── banner.svg
├── client/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       ├── main.jsx
│       ├── pages/Home.jsx
│       ├── services/api.js
│       └── components/
│           ├── ChatWindow.jsx
│           ├── CitationCard.jsx
│           ├── PdfUploader.jsx
│           ├── Sidebar.jsx
│           └── StudyToolsModal.jsx
└── server/
    ├── .env.example
    ├── index.js
    ├── package.json
    ├── config/db.js
    ├── models/
    │   ├── Chunk.js
    │   └── Document.js
    ├── routes/
    │   ├── chatRoutes.js
    │   └── documentRoutes.js
    └── utils/
        ├── geminiService.js
        └── pdfProcessor.js
```

---

## 🗄️ MongoDB Atlas Vector Index Setup

In your MongoDB Atlas cluster, create a **Vector Search** index named **`vector_index`** on the **`queryleaf.chunks`** collection:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "documentId"
    }
  ]
}
```

---

## 🚀 Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/anweshaaroy/QueryLeaf.git
cd QueryLeaf
```

### 2. Backend Setup (`server/`)
```bash
cd server
npm install
cp .env.example .env
```

Update `server/.env` with your MongoDB Atlas URI and Google Gemini API key:
```env
PORT=5000
CLIENT_URL=http://localhost:5173

MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/queryleaf?retryWrites=true&w=majority
MONGODB_DB_NAME=queryleaf

GEMINI_API_KEY=your_gemini_api_key
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite

JWT_SECRET=your_long_random_secret
MAX_DOCS_PER_OWNER=15
DAILY_CHAT_LIMIT=30
GUEST_TTL_DAYS=7
```

Start the backend API server:
```bash
npm run dev
```

### 3. Frontend Setup (`client/`)
Open a second terminal:
```bash
cd client
npm install
npm run dev
```

Visit **`http://localhost:5173`** in your browser.

---

## 📡 REST API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server & MongoDB Atlas connection health check |
| `GET` | `/api/auth/me` | Current guest/user identity and live quota summary |
| `POST` | `/api/auth/register` | Create account, issue 1-time Recovery Key & claim guest PDFs |
| `POST` | `/api/auth/login` | Sign in & claim current guest PDFs/chats |
| `POST` | `/api/auth/google` | Verify Google ID Token (when `GOOGLE_CLIENT_ID` is set) & claim guest PDFs |
| `POST` | `/api/auth/reset-password` | Self-service password reset using email + Recovery Key |
| `POST` | `/api/auth/logout` | Sign out and return to guest workspace |
| `POST` | `/api/documents/upload` | Upload PDF (w/ AI OCR for scans), deduplicate, auto-tag, & embed |
| `GET` | `/api/documents` | List owner-scoped PDFs + quota summary |
| `PATCH` | `/api/documents/:id/tag` | Update course/folder tag for an owned PDF |
| `GET` | `/api/documents/:id/page/:pageNumber` | Reconstruct page text for the Split-Screen Page Reader |
| `DELETE` | `/api/documents/:id` | Cascade delete PDF, chunks, chat history, & study cache |
| `GET` | `/api/chat/history/:documentId` | Load persisted conversation messages for a PDF |
| `DELETE` | `/api/chat/history/:documentId` | Clear saved conversation messages for a PDF |
| `POST` | `/api/chat/ask` | Grounded RAG Q&A (single or multi-PDF) with `[Page X]` citations |
| `POST` | `/api/chat/ask-stream` | Live token-streaming RAG Q&A over SSE (single or multi-PDF) |
| `POST` | `/api/chat/study-tools` | Generate or return cached `summary`, `flashcards`, or `quiz` JSON |

---

## 📦 Production Build

```bash
# Build optimized frontend bundle (client/dist)
cd client
npm run build

# Start backend server
cd ../server
npm start
```

---

## 📱 Responsive Design

<p align="center">
  <strong>🧩 Optimized For All Devices</strong>
</p>

<div align="center">

| 📱 Mobile | 📟 Tablet | 💻 Laptop | 🖥️ Desktop | 🖥️ 4K Display |
| :---: | :---: | :---: | :---: | :---: |
| `320px+` | `768px+` | `1024px+` | `1440px+` | `2560px+` |
| ✅ Optimized | ✅ Responsive | ✅ Enhanced | ✅ Full Experience | ✅ Ultra HD Ready |

</div>

### 📐 Breakpoint Strategy

- **Small Mobile (`320px – 639px`):** Single-column portal layout, `100dvh` mobile-safe viewport height, slide-over Library drawer, compact Study Tools icon bar, and full-width Page Reader overlay.
- **Tablet (`640px – 1023px`):** Two-column Starter Prompts & Citation Cards grid with touch-friendly wrapped header actions and search/tag filtering.
- **Laptop (`1024px – 1279px`):** Persistent `w-80` Emerald/Slate sidebar alongside the centered RAG chat workspace and collapsible Split-Screen Page Reader (`400px`).
- **Desktop & Wide (`1280px – 2560px+`):** Full three-pane research view (Library Sidebar + centered `max-w-3xl` chat stream + `460px` Split-Screen PDF/Page Reader).

---

<div align="center">

Built with 🌿 by **Anwesha Roy** · Powered by **MongoDB Atlas Vector Search** &amp; **Google Gemini**

[🚀 Launch Live Portal](https://query-leaf-nine.vercel.app) · [⭐ Star on GitHub](https://github.com/anweshaaroy/QueryLeaf)

</div>
