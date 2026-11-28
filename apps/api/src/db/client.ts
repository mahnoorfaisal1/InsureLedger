
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { config } from '../config.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

let pgliteInstance: PGlite | null = null;
let pgPool: pg.Pool | null = null;

async function getPglite(): Promise<PGlite> {
  if (!pgliteInstance) {
    if (config.pgliteDataDir !== 'memory://') {
      fs.mkdirSync(path.dirname(config.pgliteDataDir), { recursive: true });
    }

    pgliteInstance = new PGlite(
      config.pgliteDataDir === 'memory://' ? undefined : config.pgliteDataDir
    );

    await pgliteInstance.waitReady;
  }

  return pgliteInstance;
}

function getPgPool(): pg.Pool {
  if (!pgPool) {
    const databaseConfig = process.env.PGHOST
      ? {
          host: process.env.PGHOST,
          database: process.env.PGDATABASE,
          user: process.env.PGUSER,
          password: process.env.PGPASSWORD,
          port: Number(process.env.PGPORT ?? 5432),
        }
      : {
          connectionString: config.databaseUrl,
        };

    pgPool = new pg.Pool({
      ...databaseConfig,
      ssl:
        process.env.PGSSLMODE === 'require'
          ? { rejectUnauthorized: false }
          : undefined,
      max: 10,
    });
  }

  return pgPool;
}

export const db: DbClient = {
  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    if (config.usePglite) {
      const client = await getPglite();
      const res = await client.query<T>(sql, params);

      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }

    const pool = getPgPool();
    const res = await pool.query(sql, params);

    return {
      rows: res.rows as T[],
      rowCount: res.rowCount ?? res.rows.length,
    };
  },

  async exec(sql: string): Promise<void> {
    if (config.usePglite) {
      const client = await getPglite();
      await client.exec(sql);
      return;
    }

    const pool = getPgPool();
    await pool.query(sql);
  },
};

export async function withTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  if (config.usePglite) {
    const client = await getPglite();

    return client.transaction(async (pgliteTx) => {
      const txWrapper: DbClient = {
        async query<R = Record<string, unknown>>(
          sql: string,
          params: unknown[] = []
        ) {
          const res = await pgliteTx.query<R>(sql, params);

          return {
            rows: res.rows,
            rowCount: res.affectedRows ?? res.rows.length,
          };
        },

        async exec(sql: string) {
          await pgliteTx.exec(sql);
        },
      };

      return fn(txWrapper);
    });
  }

  const pool = getPgPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const txWrapper: DbClient = {
      async query<R = Record<string, unknown>>(
        sql: string,
        params: unknown[] = []
      ) {
        const res = await client.query(sql, params);

        return {
          rows: res.rows as R[],
          rowCount: res.rowCount ?? res.rows.length,
        };
      },

      async exec(sql: string) {
        await client.query(sql);
      },
    };

    const result = await fn(txWrapper);

    await client.query('COMMIT');

    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function resetTestDatabase(): Promise<void> {
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
}
