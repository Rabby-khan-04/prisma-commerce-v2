import type { CorsOptions } from "cors";
import cors from "cors";
import { AuthorizationError } from "../infra/errors/app-error";
import { env } from "./env";

export function configCors() {
  const origins = new Set(env.CORS_ORIGINS);

  const corsOptions: CorsOptions = {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (!origins.has(origin))
        return cb(
          new AuthorizationError(`CORS: ${origin} unauthorized or not allowed`),
          false,
        );
      return cb(null, true);
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  };

  return cors(corsOptions);
}
