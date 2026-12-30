import { db } from "../src/database/index.js";
import { query } from "../src/modules/auth/repository.js";
try {
  const rows = await query(
    "SELECT TABLE_NAME child, REFERENCED_TABLE_NAME parent,CONSTRAINT_NAME fk, GROUP_CONCAT(COLUMN_NAME ORDER BY k.ORDINAL_POSITION) cols, MAX(IS_NULLABLE='YES') optional FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.COLUMNS USING(TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME) WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL GROUP BY TABLE_NAME, REFERENCED_TABLE_NAME,CONSTRAINT_NAME ORDER BY child,fk",
  );
  console.log("# Quan hệ MySQL · migration 089\n\n```mermaid\nerDiagram");
  for (const row of rows)
    console.log(
      row.parent,
      Number(row.optional) ? "|o--o{" : "||--o{",
      row.child,
      ': "' + row.cols + '"',
    );
  console.log("```");
} finally {
  await db.close();
}
