/** The little of Cloudflare's runtime this Worker uses; its full types are not a dependency of the game. */
declare module 'cloudflare:workers' {
  export interface DurableObjectState {
    storage: {
      sql: { exec(query: string, ...values: (string | number | null)[]): { toArray(): Record<string, unknown>[] } };
      transactionSync<T>(callback: () => T): T;
    };
  }
  export abstract class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}
