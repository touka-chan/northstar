import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ValidationPipe, Logger } from "@nestjs/common";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { assertProxySecret } from "./common/client-ip";

/**
 * Number of proxy hops in front of the API whose X-Forwarded-For entries are
 * trusted. Unset or 0 keeps Express' default (no trusted proxy). The header is
 * never trusted blindly: only the configured hops from the right count.
 */
function trustProxyHops(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 0;
  const hops = Number(value);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new Error("TRUST_PROXY_HOPS must be a non-negative integer");
  }
  return hops;
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const hops = trustProxyHops(process.env.TRUST_PROXY_HOPS);
  if (hops > 0) app.set("trust proxy", hops);
  assertProxySecret(process.env.PROXY_SHARED_SECRET);
  app.use(helmet());
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: (process.env.CORS_ORIGIN ?? "http://localhost:3000").split(","),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })
  );
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  Logger.log(`Northstar API listening on http://localhost:${port}/api`, "Bootstrap");
}

void bootstrap();
