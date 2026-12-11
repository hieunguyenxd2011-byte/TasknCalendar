// Phần của D1 mà worker.mjs dùng, chạy trên SQLite có sẵn trong Node (thử và kiểm thử).
import { DatabaseSync } from 'node:sqlite';

export function createDatabase(file = ':memory:') {
  const database = new DatabaseSync(file);
  const statement = (sql, values = []) => {
    const execute = () => database.prepare(sql).all(...values).map((row) => ({ ...row }));
    return {
      bind: (...next) => statement(sql, next),
      execute,
      all: async () => ({ results: execute() }),
      first: async () => execute()[0] ?? null,
      run: async () => { execute(); return {}; },
    };
  };
  return {
    prepare: (sql) => statement(sql),
    // D1 chạy một lô trong cùng giao dịch.
    async batch(statements) {
      database.exec('BEGIN');
      try {
        const results = statements.map((item) => ({ results: item.execute() }));
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
}
