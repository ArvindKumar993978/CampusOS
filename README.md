# CampusOS

Unified multi-tenant college operating system built with **React + TypeScript + Tailwind (PWA)**, **Node.js + Express + Socket.IO**, and **PostgreSQL + Prisma**.

## Quick Start (Zero-Docker Default)

Everything runs out of the box with embedded PostgreSQL (`PGlite`):

1. **Install dependencies** (already done if cloned/generated here)
   ```bash
   npm install
   ```

2. **Start the database in one terminal (or use `npm run dev` directly once seeded)**
   ```bash
   npm run db:local -w apps/api
   ```
   And in another terminal:
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

3. **Run Embedded DB + API + Web in one command**
   ```bash
   npm run dev
   ```
   - Web App: http://localhost:5173
   - API Health: http://localhost:4000/api/v1/health

*(Optional: If using Docker Desktop with `docker-compose up -d`, `npm run dev` will detect port `5432` is already listening and use your Docker PostgreSQL automatically.)*

## Demo Accounts (Seeded)
All demo accounts use password `Password@123` (Institution code: `DIT2026`):
- **Admin**: `admin@dit.edu`
- **Teacher**: `rao@dit.edu`
- **Class Representative (CR)**: `arjun.cr@dit.edu`
- **Student (Below 75% Alert Demo)**: `priya@dit.edu`
