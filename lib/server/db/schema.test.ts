import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getTableColumns, is } from "drizzle-orm";
import { PgDialect, PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./schema";

const MIGRATIONS = fileURLToPath(new URL("../../../drizzle/", import.meta.url));
const GENERATE_HINT = "the schema changed without a migration: run `npm run db:generate` and commit the new files in drizzle/";

type Snapshot = {
  tables: Record<string, { name: string; columns: Record<string, unknown>; checkConstraints: Record<string, { value: string }> }>;
};
type Journal = { entries: { idx: number; tag: string }[] };

const journal = JSON.parse(readFileSync(`${MIGRATIONS}meta/_journal.json`, "utf8")) as Journal;
const latest = journal.entries.at(-1)!;
const snapshot = JSON.parse(
  readFileSync(`${MIGRATIONS}meta/${String(latest.idx).padStart(4, "0")}_snapshot.json`, "utf8"),
) as Snapshot;

const tables = Object.values(schema as Record<string, unknown>).filter((value): value is PgTable => is(value, PgTable));
const dialect = new PgDialect();
/** CHECK constraints of a table as drizzle-kit writes them into a snapshot: name -> SQL. */
const checksOf = (table: PgTable) =>
  Object.fromEntries(getTableConfig(table).checks.map((c) => [c.name, dialect.sqlToQuery(c.value).sql]));
const snapshotTable = (table: PgTable) => snapshot.tables[`public.${getTableConfig(table).name}`];

describe("database schema", () => {
  it("has a CHECK constraint with exactly the allowed values for every enum column", () => {
    let enumColumns = 0;
    for (const table of tables) {
      const { name } = getTableConfig(table);
      const checks = checksOf(table);
      for (const column of Object.values(getTableColumns(table))) {
        const allowed: readonly string[] = column.enumValues ?? [];
        if (allowed.length === 0) continue;
        enumColumns += 1;
        const constraint = `${name}_${column.name}_check`;
        const sql = checks[constraint];
        expect(sql, `${constraint} is missing: add enumCheck() for ${name}.${column.name}`).toBeDefined();
        const listed = [...(sql ?? "").matchAll(/'([^']*)'/g)].map((m) => m[1]);
        expect(listed, `${constraint} must list the column's enum values`).toEqual([...allowed]);
      }
    }
    expect(enumColumns).toBe(11);
  });

  it("matches the latest migration snapshot (tables, columns and CHECK constraints)", () => {
    expect(Object.keys(snapshot.tables).sort(), GENERATE_HINT).toEqual(tables.map((t) => `public.${getTableConfig(t).name}`).sort());
    for (const table of tables) {
      const snap = snapshotTable(table)!;
      const columns = Object.values(getTableColumns(table)).map((c) => c.name);
      expect(Object.keys(snap.columns).sort(), `${snap.name}: ${GENERATE_HINT}`).toEqual(columns.sort());
      const fromSnapshot = Object.fromEntries(Object.entries(snap.checkConstraints).map(([k, v]) => [k, v.value]));
      expect(fromSnapshot, `${snap.name}: ${GENERATE_HINT}`).toEqual(checksOf(table));
    }
  });

  it("lists every migration file in the journal, so none is skipped by db:migrate", () => {
    const files = readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.replace(/\.sql$/, ""))
      .sort();
    expect(files).toEqual(journal.entries.map((e) => e.tag));
  });
});
