import { Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from "@nestjs/throttler";
import type { Request } from "express";
import { getClientIp } from "../client-ip";

/**
 * Throttles by the effective client IP (trusted proxy header or req.ip), so
 * every existing limit and @Throttle decorator keeps working unchanged.
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector
  ) {
    super(options, storage, reflector);
  }

  protected getTracker(request: Record<string, unknown>): Promise<string> {
    return Promise.resolve(getClientIp(request as unknown as Request) || "unknown");
  }
}
