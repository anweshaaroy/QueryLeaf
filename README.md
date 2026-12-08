# QueryLeaf

**Smart RAG & PDF Assistant** powered by the MERN Stack, MongoDB Atlas Vector Search, and Google Gemini API.

Upload PDF documents, index their content page-by-page with 768-dimension semantic embeddings, ask grounded questions with clickable `[Page X]` citations, and generate AI study materials (Summaries, Flip Flashcards, and Interactive Quizzes).

---

## Features

- **Page-Aware PDF Ingestion:** Extracts text per page (`pdf-parse`), detects unreadable/scanned PDFs (`422`), and creates boundary-aware overlapping chunks (`~600–800` chars, `120`-char overlap).
- **768-Dimension Semantic Indexing:** Generates L2-normalized 768-d vectors (`gemini-embedding-001` via `@google/genai`) stored in MongoDB Atlas (`queryleaf.chunks`).
- **Grounded Q&A with Inline Citations:** Runs `$vectorSearch` scoped by `documentId` and synthesizes answers strictly from retrieved chunks with clickable `[Page X]` pills and expandable source cards.
- **AI Study Tools Modal:** Generates structured JSON **Summaries**, **3D Flip Flashcards**, and **Scored Multiple-Choice Quizzes** across representative pages of the active PDF.
- **Emerald / Slate Dark-Mode UI:** Built with React, Vite, Tailwind CSS v4, and isolated per-document chat & study caches.
- **Production Hardening:** Rate limiting (`express-rate-limit`), CORS origin allowlist, MIME + `%PDF-` magic-byte checks, and atomic upload rollback on failure.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS v4, Axios, Lucide React, `react-markdown` |
| **Backend** | Node.js (ESM), Express.js, Mongoose, Multer (`memoryStorage`), `pdf-parse`, `express-rate-limit` |
| **Database** | MongoDB Atlas (`queryleaf` database + `$vectorSearch` `vector_index`) |
| **AI Models** | `@google/genai` (`gemini-embedding-001` @ 768 dims, `gemini-3.5-flash-lite` w/ fallback) |

---

## Project Structure

```text
QueryLeaf/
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

## Prerequisites & Setup

### 1. MongoDB Atlas Vector Index
In your MongoDB Atlas cluster, create a Vector Search index named **`vector_index`** on the **`queryleaf.chunks`** collection:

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

### 2. Backend Setup (`server/`)
```bash
cd server
npm install
cp .env.example .env
```

Edit `server/.env` with your credentials:
```env
PORT=5000
CLIENT_URL=http://localhost:5173
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/queryleaf?retryWrites=true&w=majority
MONGODB_DB_NAME=queryleaf
GEMINI_API_KEY=your_gemini_api_key
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
GEMINI_CHAT_MODEL=gemini-3.5-flash-lite
```

Start the backend:
```bash
npm run dev
```

### 3. Frontend Setup (`client/`)
```bash
cd client
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server & MongoDB Atlas connection status |
| `POST` | `/api/documents/upload` | Upload PDF (`pdf` field, max `15 MB`), chunk, embed, & store |
| `GET` | `/api/documents` | List indexed PDFs sorted newest first |
| `DELETE` | `/api/documents/:id` | Cascade delete a PDF and all its vector chunks |
| `POST` | `/api/chat/ask` | Semantic `$vectorSearch` + grounded answer with `[Page X]` citations |
| `POST` | `/api/chat/study-tools` | Generate `summary`, `flashcards`, or `quiz` JSON |

---

## Production Build

```bash
# Build frontend static bundle (client/dist)
cd client
npm run build

# Start backend server
cd ../server
npm start
```
