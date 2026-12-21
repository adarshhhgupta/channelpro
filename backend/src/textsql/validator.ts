import { astVisitor, parse, Statement } from 'pgsql-ast-parser';
import { ALLOWED_RELATIONS, TSQL_SCHEMA } from './schema';

export class SqlRejected extends Error {}

/** Functions the model may use. Anything else (pg_sleep, set_config, pg_read_file, dblink, ...) is refused. */
const ALLOWED_FUNCTIONS = new Set([
  'count', 'sum', 'avg', 'min', 'max', 'coalesce', 'nullif', 'greatest', 'least', 'round', 'ceil', 'ceiling', 'floor', 'abs',
  'lower', 'upper', 'length', 'trim', 'ltrim', 'rtrim', 'concat', 'date_trunc', 'to_char', 'now', 'age', 'string_agg',
  'array_agg', 'bool_or', 'bool_and', 'row_number', 'rank', 'dense_rank', 'lag', 'lead',
]);

const SELECT_LIKE = new Set(['select', 'union', 'union all', 'with', 'values']);

function reject(msg: string): never {
  throw new SqlRejected(msg);
}

/**
 * Accepts exactly one read-only query over the allow-listed tsql views, else throws SqlRejected.
 * Returns the SQL ready to wrap (no trailing semicolon). This is one layer of defence: the database
 * role, read-only transaction, timeout and per-request tenant setting enforce the same rules again.
 */
export function validateSelectOnly(rawSql: string): string {
  if (typeof rawSql !== 'string' || !rawSql.trim()) reject('Empty query');
  if (rawSql.length > 4000) reject('Query is too long');
  // Constructs where our parser and PostgreSQL's lexer could disagree about where a statement ends:
  // comments (the parser tolerates unterminated ones), dollar-quoting and backslash escapes. A generated
  // analytics query never needs them, so refuse rather than guess.
  if (/--|\/\*|\$|\\/.test(rawSql)) reject('Comments, dollar-quoting and backslashes are not allowed');

  let statements: Statement[];
  try {
    statements = parse(rawSql);
  } catch {
    reject('Could not parse the query as a single PostgreSQL SELECT'); // fail closed
  }
  if (statements.length !== 1) reject('Exactly one statement is allowed');
  const stmt = statements[0];
  if (!SELECT_LIKE.has(stmt.type)) reject('Only SELECT queries are allowed');

  const cteNames = new Set<string>();
  const visitor = astVisitor((map) => ({
    tableRef: (t) => {
      const isCte = !t.schema && cteNames.has(t.name);
      const isView = (t.schema === TSQL_SCHEMA || !t.schema) && ALLOWED_RELATIONS.has(t.name);
      if (!isCte && !isView) reject(`Relation not allowed: ${t.schema ? `${t.schema}.` : ''}${t.name}`);
      map.super().tableRef(t);
    },
    call: (c) => {
      if (c.function.schema || !ALLOWED_FUNCTIONS.has(c.function.name.toLowerCase())) reject(`Function not allowed: ${c.function.schema ? `${c.function.schema}.` : ''}${c.function.name}`);
      map.super().call(c);
    },
    fromCall: () => reject('Table-valued functions are not allowed'),
    insert: () => reject('Data-modifying statements are not allowed'),
    update: () => reject('Data-modifying statements are not allowed'),
    delete: () => reject('Data-modifying statements are not allowed'),
    with: (w) => {
      for (const b of w.bind) cteNames.add(b.alias.name);
      map.super().with(w);
    },
    withRecursive: () => reject('Recursive queries are not allowed'),
    selection: (s) => {
      if (s.for) reject('Row-locking clauses are not allowed');
      map.super().selection(s);
    },
  }));
  visitor.statement(stmt);

  return rawSql.replace(/[;\s]+$/, '').trim();
}
