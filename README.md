<p align="center">
  <img src="assets/banner.svg" alt="QueryLeaf Banner" width="100%" />
</p>

<div align="center">

# 🌿 QueryLeaf

**AI Research Workspace & Smart PDF Assistant with Page-Aware Vector Search, LaTeX Math, Inline Citations & Study Tools**

<p>
  <a href="https://query-leaf-nine.vercel.app" target="_blank">
    <img src="https://img.shields.io/badge/%F0%9F%9A%80_LIVE_DEMO-QUERY--LEAF--NINE.VERCEL.APP-10b981?style=for-the-badge&logo=vercel&logoColor=white&labelColor=0f172a" alt="Live Demo" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19.3-38bdf8?style=flat-square&logo=react&logoColor=white" alt="React 19.3" />
  <img src="https://img.shields.io/badge/Vite-8.4-646cff?style=flat-square&logo=vite&logoColor=white" alt="Vite 8.4" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.3-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.3" />
  <img src="https://img.shields.io/badge/KaTeX-LaTeX_Math-10b981?style=flat-square" alt="KaTeX Math Rendering" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-5.3-0f172a?style=flat-square&logo=express&logoColor=white" alt="Express 5.3" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas_Vector_Search-10b981?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
  <img src="https://img.shields.io/badge/Google_Gemini-3.5_Flash_Lite-4285f4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <img src="https://img.shields.io/badge/Embeddings-768--d_Cosine-059669?style=flat-square" alt="768-d Cosine Embeddings" />
</p>

<p>
  A full-stack MERN + RAG workspace that extracts standard and scanned PDFs page-by-page, indexes normalized 768-dimension semantic vectors in <strong>MongoDB Atlas</strong>, renders rich <strong>Google Gemini</strong> answers with <strong>KaTeX math</strong> and clickable <code>[Page X]</code> citations, verifies sources in a split-screen reader, and generates interactive summaries, flashcards, and quizzes.
</p>

</div>

---

## 🌿 Overview

**QueryLeaf** turns static PDF documents into an interactive, hallucination-resistant research and study workspace. Instead of losing page context or relying on guesswork, QueryLeaf extracts text per page (with automatic **AI OCR fallback** for scanned PDFs), splits content into overlapping boundary-aware chunks (`~600–800` characters), generates L2-normalized **768-dimension** embeddings (`gemini-embedding-001`), and retrieves relevant passages via **MongoDB Atlas `$vectorSearch`**.

For broad document-wide questions (`summarize`, `overview`, `structure`, `main arguments`), QueryLeaf automatically switches to **Smart Full-Document Sampling** across all pages without wasting embedding quota. Every answer includes clickable `[Page X]` citation badges, collapsible source excerpts, rendered **LaTeX math equations**, and a built-in **Split-Screen Page Reader**.

---

## ✨ Key Features

- **📄 Page-Aware PDF Ingestion, AI OCR & Deduplication:** Extracts PDFs page-by-page using `pdf-parse` with a custom `pagerender` hook, falls back to Gemini multimodal OCR for scanned PDFs, auto-tags course codes from filenames, and deduplicates uploads using SHA-256 hashing.
- **🧠 Hybrid Retrieval + Smart Full-Document Sampling:** Uses `$vectorSearch` (`topK = 6` single-PDF, `8` multi-PDF) for targeted questions and automatically samples up to **16** evenly spaced chunks across all pages for broad summary/structure queries (skipping query embedding calls and targeting `page \d+` safely).
- **∑ LaTeX Math Rendering & Clean Markdown:** Renders inline and display mathematical equations (`$p_c < 10\%$`, `$\alpha = 2r$`, `$3 \times 3$`) cleanly in dark mode via `remark-math`, `rehype-katex`, and `KaTeX`.
- **📎 Clean Inline Citations & Collapsible Sources:** Displays crisp, clickable `[Page X]` pills (stripping repetitive filenames in single-PDF mode), repairs broken PDF spacing/hyphens in source snippets, and keeps `Sources (N)` collapsed by default for a clutter-free chat stream.
- **📖 Split-Screen Document / Page Reader:** Opens the exact cited page side-by-side with **PDF / Text** view toggle, automatic **chunk overlap deduplication**, broken hyphen/decimal cleanup, and snippet highlighting.
- **📚 Multi-PDF Comparison & Library Search:** Filter PDFs by course/folder tag, search by filename, and select **2–5 PDFs** together in Compare mode to synthesize cross-document answers.
- **🎓 Whole-PDF AI Study Tools (Cached in MongoDB):** Samples up to **48** chunks across the document to generate and cache:
  - **Summaries:** Multi-paragraph overview, `6–8` detailed Key Concepts with clickable `Page X` reader links, `6–8` takeaways, and header **`Export .md`**.
  - **Flashcards:** Interactive 3D flip cards with **Anki CSV export**.
  - **Quizzes:** Scored multiple-choice practice quizzes with explanations.
- **🔐 Hybrid Guest-First Auth & Zero-SMTP Recovery:** Instant guest workspace via HMAC-signed `httpOnly` session cookies (`7`-day TTL cleanup), Email/Password JWT auth with **one-time rotating Recovery Keys** (no mail server required), optional **Google Sign-In**, and automatic transfer of guest PDFs/chats upon login.
- **📊 Per-Owner Quotas & Hardening:** Enforces configurable document (`15` PDFs) and daily Q&A (`30`/day) quotas, `express-rate-limit`, `CLIENT_URL` CORS allowlist, MIME + `%PDF-` signature validation, atomic rollback on upload failure, and production-safe wake-up notices.
- **⚡ Optimized Vite 8 Build:** Configured Rolldown vendor `codeSplitting` (`react-vendor`, `katex-vendor`, `index`) for fast browser caching and zero chunk-size warnings.

---

## 🧠 Architecture & RAG Pipeline

```mermaid
flowchart LR
    A["PDF Upload\n(Multer 15 MB)"] --> B["Page-Aware Extraction\n(pdf-parse + AI OCR)"]
    B --> C["Overlapping Chunker\n(~600–800 chars)"]
    C --> D["768-d Embeddings\n(gemini-embedding-001 + L2)"]
    D --> E[("MongoDB Atlas\nqueryleaf.chunks\n(vector_index)")]
    F["User Question"] --> G{"Broad Summary\nQuery?"}
    G -->|No| H["Query Embedding\n+ $vectorSearch"]
    G -->|Yes| I["Even Full-Doc Sampling\n(up to 16 chunks)"]
    H --> E
    E --> J["Gemini Synthesis\n(gemini-3.5-flash-lite)"]
    I --> J
    J --> K["Streaming Markdown + KaTeX\n+ Clickable [Page X] Pills"]
    K --> L["Split-Screen Page Reader\n(Deduplicated Text / PDF)"]
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19.3`, Vite `8.4` (Rolldown code splitting), Tailwind CSS `4.3`, Axios, Lucide React, `react-markdown`, `remark-math`, `rehype-katex`, `katex` |
| **Backend** | Node.js (ESM), Express `5.3`, Mongoose `9.13`, Multer (`memoryStorage`), `pdf-parse`, `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `express-rate-limit` |
| **Database** | MongoDB Atlas (`queryleaf` · `documents`, `chunks`, `conversations`, `studyartifacts`, `users`, `usagelogs` + `vector_index`) |
| **AI Models** | `@google/genai` (`gemini-embedding-001` @ `768` dims, `gemini-3.5-flash-lite` with model fallback) |
| **Deployment** | Frontend on **Vercel** · Backend API on **Render** |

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
│       ├── pages/
│       │   └── Home.jsx
│       ├── services/
│       │   └── api.js
│       ├── utils/
│       │   └── exportUtils.js
│       └── components/
│           ├── AuthModal.jsx
│           ├── ChatWindow.jsx
│           ├── CitationCard.jsx
│           ├── PdfUploader.jsx
│           ├── PdfViewerPane.jsx
│           ├── Sidebar.jsx
│           └── StudyToolsModal.jsx
└── server/
    ├── .env.example
    ├── index.js
    ├── package.json
    ├── config/
    │   └── db.js
    ├── middleware/
    │   └── authMiddleware.js
    ├── models/
    │   ├── Chunk.js
    │   ├── Conversation.js
    │   ├── Document.js
    │   ├── StudyArtifact.js
    │   ├── UsageLog.js
    │   └── User.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── chatRoutes.js
    │   └── documentRoutes.js
    └── utils/
        ├── geminiService.js
        ├── pdfProcessor.js
        └── quotaService.js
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
GOOGLE_CLIENT_ID=optional_google_oauth_client_id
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

*(Optional: add `VITE_GOOGLE_CLIENT_ID` in `client/.env` to enable Google Sign-In in `AuthModal`.)*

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
| `POST` | `/api/chat/ask-stream` | Live token-streaming RAG Q&A over SSE (w/ smart summary sampling) |
| `POST` | `/api/chat/study-tools` | Generate or return cached `summary`, `flashcards`, or `quiz` JSON |

---

## ☁️ Deployment

- **Frontend (Vercel):** Set Root Directory to `client`, configure `VITE_API_URL` pointing to your deployed backend, and auto-deploy from `main` → [`query-leaf-nine.vercel.app`](https://query-leaf-nine.vercel.app).
- **Backend (Render):** Set Root Directory to `server`, build command `npm install`, start command `npm start`, and configure all environment variables (`CLIENT_URL`, `MONGODB_URI`, `GEMINI_API_KEY`, `JWT_SECRET`, etc.) → [`queryleaf-xqw9.onrender.com`](https://queryleaf-xqw9.onrender.com).

---

## 📦 Production Build

```bash
# Build optimized & code-split frontend bundle (client/dist)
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

- **Small Mobile (`320px – 639px`):** Single-column portal layout, `100dvh` mobile-safe viewport height, direct Welcome upload CTA, slide-over Library drawer, and full-width Page Reader overlay.
- **Tablet (`640px – 1023px`):** Two-column Starter Prompts & Citation Cards grid with touch-friendly wrapped header actions and search/tag filtering.
- **Laptop (`1024px – 1279px`):** Persistent `w-80` Emerald/Slate sidebar with pixel-aligned header/footer rails alongside the centered RAG workspace and collapsible Split-Screen Page Reader (`400px`).
- **Desktop & Wide (`1280px – 2560px+`):** Full three-pane research view (Library Sidebar + centered `max-w-3xl` chat stream + `460px` Split-Screen PDF/Page Reader).
