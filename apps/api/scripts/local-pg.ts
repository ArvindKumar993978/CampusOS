import net from "node:net";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const PORT = 5432;
const HOST = "127.0.0.1";
const DATA_DIR = path.resolve(import.meta.dirname, "../prisma/pgdata");

function isPortOpen(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      resolve(false);
    });
  });
}

async function main() {
  if (await isPortOpen(PORT, HOST)) {
    console.log(`PostgreSQL is already listening on ${HOST}:${PORT}. Using existing server.`);
    // Keep alive cleanly if launched via concurrently so it does not trigger exit
    if (process.argv.includes("--keep-alive")) {
      setInterval(() => {}, 60_000);
    }
    return;
  }

  const db = await PGlite.create({ dataDir: DATA_DIR });
  // Ensure expected database & role exist if queried
  await db.exec(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'campusos') THEN
        CREATE ROLE campusos WITH LOGIN SUPERUSER PASSWORD 'campusos_dev_password';
      END IF;
    END $$;
  `);

  const server = new PGLiteSocketServer({
    db,
    port: PORT,
    host: HOST,
    maxConnections: 15,
  });

  await server.start();
  console.log(`Embedded PostgreSQL (PGlite) listening on ${HOST}:${PORT} (data: ${DATA_DIR})`);

  const shutdown = async () => {
    await server.stop();
    await db.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start local PostgreSQL:", err);
  process.exit(1);
});
