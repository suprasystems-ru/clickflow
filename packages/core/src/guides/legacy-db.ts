import { logger } from '@/core/logger';
import { ClickFlowDB, db } from './db';

const LEGACY_DB_NAME = 'clickflow_legacy';
const MIGRATION_FLAG = 'clickflowDbMigrated';
const TABLES = ['guides', 'steps', 'screenshots', 'snapshots', 'voiceClips', 'transcripts', 'guideMerges'] as const;

async function copyLegacyRows(): Promise<void> {
  if (globalThis.localStorage?.getItem(MIGRATION_FLAG)) return;
  const legacy = new ClickFlowDB(LEGACY_DB_NAME);
  try {
    await legacy.open();
    for (const table of TABLES) {
      const target = db.table(table);
      if ((await target.count()) > 0) continue;
      const rows = await legacy.table(table).toArray();
      if (rows.length > 0) await target.bulkPut(rows);
    }
    globalThis.localStorage?.setItem(MIGRATION_FLAG, '1');
  } catch (err) {
    logger.error('Legacy database migration failed', err);
  } finally {
    legacy.close();
  }
}

export function migrateLegacyDatabase(): Promise<void> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return copyLegacyRows();
  return locks.request<void>('clickflow-db-migration', () => copyLegacyRows());
}
