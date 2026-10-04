import { startServer } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const server = await startServer(config);
server.fastify.log.info(`Sheng Ji server listening on ${server.url}${config.debug ? " (debug tools enabled)" : ""}`);

const shutdown = () => {
  void server.close().then(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
