// Collider's desktop on/off switch. While this process runs, Collider is ON in Brave.
// The desktop shortcut starts and stops it. It listens only on this laptop (127.0.0.1).
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

export const SWITCH_PORT = 27150;

export function startSwitchServer(port = SWITCH_PORT) {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      if (req.method === "GET" && req.url === "/status") {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ on: true, app: "collider" }));
      } else if (req.method === "POST" && req.url === "/stop") {
        // The desktop switch asks us to turn off through this endpoint. We just
        // close the server; with no work left pending, this process then exits on
        // its own, so nothing has to hunt for and kill a process by id.
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ stopped: true }));
        server.close();
      } else {
        res.writeHead(404).end();
      }
    });
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

// Run directly (by the desktop shortcut): serve until stopped.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startSwitchServer().catch((e) => {
    console.error(e.code === "EADDRINUSE" ? "Collider is already on." : e.message);
    process.exit(1);
  });
}
