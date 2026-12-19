import http from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { initSocketServer } from "./realtime/socket.js";

const app = createApp();
const server = http.createServer(app);

initSocketServer(server);

server.listen(env.PORT, () => {
  console.log(`CampusOS API + Socket.IO listening on http://localhost:${env.PORT}`);
});
