import app from "./app";
import { env } from "./config/env";

const port = env.PORT;
let server: ReturnType<typeof app.listen> | undefined;

async function startServer() {
  try {
    server = app.listen(port, () => {
      console.log(`Prsima commerce SERVER is running on PORT: ${port}`);
    });
  } catch (error) {
    console.error(`ERROR: While starting the server!! ERROR: ${error}`);
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down server...`);
  await new Promise<void>((resolve) =>
    server ? server.close(() => resolve()) : resolve(),
  );
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("uncaughtException", (e) => {
  console.log(`Uncaught exception, ERROR: ${e}`);
  process.exit(1);
});

process.on("unhandledRejection", (r) => {
  console.log(`Unhandled rejection, REGECTION: ${r}`);
  process.exit(1);
});

startServer();
