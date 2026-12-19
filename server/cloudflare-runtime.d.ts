interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface CloudflareWorkerEnvironment {
  DB: D1DatabaseLike;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  PLAYBEAT_PIN?: string;
  ADMIN_TOKEN?: string;
}

interface CloudflareExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

declare module 'cloudflare:workers' {
  export const env: CloudflareWorkerEnvironment;
}

declare module 'cloudflare:node' {
  export function httpServerHandler(server: unknown): {
    fetch(
      request: Request,
      env: CloudflareWorkerEnvironment,
      ctx: CloudflareExecutionContextLike
    ): Promise<Response>;
  };
}
