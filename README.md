# TeachStuf

AI-powered learning platform built with React, TypeScript, FastAPI, and PostgreSQL (pgvector).

## Prerequisites

Install the following before running the project:

- Git
- Node.js (LTS) and pnpm
- Python 3.12+ and uv
- Docker (Docker Desktop on Windows/macOS)

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/DevrayePatil/TeachStuf.git
cd TeachStuf
```

### 2. Start the database

Start Docker, then run:

```bash
docker run -d --name teachstuf-postgres -e POSTGRES_USER=teachstuf -e POSTGRES_PASSWORD=teachstuf_dev_password -e POSTGRES_DB=teachstuf -p 127.0.0.1:5432:5432 -v teachstuf_postgres_data:/var/lib/postgresql/data pgvector/pgvector:pg16
```

If the container already exists, use `docker start teachstuf-postgres` instead.

> The database requires pgvector. The existing Docker Compose configuration uses a plain PostgreSQL image, so use the command above until that configuration is updated.

### 3. Start the backend

Open a terminal in the project root:

```bash
cd server
uv sync
uv run server
```

The backend automatically creates database tables and a development admin account. No `.env` file is required for the default local setup. The first dependency installation may take several minutes.

### 4. Start the frontend

Open a second terminal in the project root:

```bash
cd client
pnpm install
pnpm dev
```

### 5. Open the application

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend health check | http://127.0.0.1:8000/api/health |
| API documentation | http://127.0.0.1:8000/docs |

Register a learner account through the application. To sign in as an administrator, use the development credentials generated in `server/data/.admin_credentials`.

## Enable AI Features (Optional)

To enable the AI tutor, embeddings, and semantic search, create a `server/.env` file and add your OpenAI API key:

```dotenv
OPENAI_API_KEY=your_openai_api_key
```

Restart the backend after saving the file. Do not commit `.env` or your API key.

## Running the Project Again

From the project root:

```bash
docker start teachstuf-postgres
```

Backend (terminal 1):

```bash
cd server
uv run server
```

Frontend (terminal 2):

```bash
cd client
pnpm dev
```

## Troubleshooting

- **Database connection failed:** Check that Docker is running and the database container has started. If you created `server/.env`, ensure its database settings match the Docker command.
- **Port already in use:** Ensure ports 5432 and 8000 are free; use the frontend URL printed by Vite.
- **AI tutor not working:** Check that a valid OpenAI API key is configured and restart the backend.
