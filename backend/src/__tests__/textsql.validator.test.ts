import { describe, expect, it } from 'vitest';
import { SqlRejected, validateSelectOnly } from '../textsql/validator';

const ok = (sql: string) => expect(() => validateSelectOnly(sql)).not.toThrow();
const bad = (sql: string) => expect(() => validateSelectOnly(sql)).toThrow(SqlRejected);

describe('text-to-SQL validator', () => {
  it('accepts plain read-only queries over the tsql views', () => {
    ok('SELECT name, stock.qty FROM tsql.products p JOIN tsql.stock ON stock.product_id = p.id');
    ok("select shop_name from tsql.retailers where area ilike '%market%' order by 1 limit 10;");
    ok('select r.shop_name, sum(i.amount) from tsql.invoices i join tsql.retailers r on r.id = i.retailer_id group by 1');
    ok('with due as (select retailer_id, sum(amount) a from tsql.invoices group by 1) select * from due');
    ok("select to_char(due_date, 'YYYY-MM') m, count(*) from tsql.invoices group by m");
    ok('select a from tsql.stock union all select b from tsql.stock');
    ok('select (select count(*) from tsql.tasks) as n');
  });

  it('strips a trailing semicolon', () => {
    expect(validateSelectOnly('select 1 ;; ')).toBe('select 1');
  });

  it('rejects multiple statements', () => {
    bad('select 1; select 2');
    bad('select * from tsql.products; drop table ws_records');
    bad('select 1; delete from tsql.products');
  });

  it('rejects anything that is not a SELECT', () => {
    for (const s of [
      'delete from tsql.products', "update tsql.products set name='x'", "insert into tsql.products(id) values (1)",
      'drop table ws_records', 'truncate ws_records', 'create table t(a int)', 'alter role x superuser', 'grant all on x to y',
      'set role postgres', "copy ws_records to '/tmp/x'", 'call do_it()', 'do $$ begin end $$', 'explain select 1', 'select * into t from tsql.products',
    ]) bad(s);
  });

  it('rejects data-modifying CTEs, including nested ones', () => {
    bad('with d as (delete from tsql.products returning *) select * from d');
    bad('select * from tsql.products where id in (with d as (update tsql.stock set qty=0 returning product_id) select product_id from d)');
    bad('with recursive r as (select 1 union all select 1 from r) select * from r');
  });

  it('rejects relations outside the allow-list (tenant tables, catalogs, other schemas)', () => {
    for (const s of [
      'select * from ws_records', 'select * from public.ws_records', 'select * from ws_accounts', 'select * from users',
      'select * from pg_catalog.pg_shadow', 'select * from pg_user', 'select * from information_schema.tables',
      'select * from tsql.products p join ws_records r on true', 'select * from (select * from ws_records) x',
      'select * from tsql.products where id in (select id from ws_accounts)', 'select * from other.products',
    ]) bad(s);
  });

  it('rejects dangerous or unknown functions and table functions', () => {
    for (const s of [
      'select pg_sleep(10)', "select set_config('app.tenant_id','x',false)", "select current_setting('app.tenant_id')",
      "select pg_read_file('/etc/passwd')", "select lo_import('/etc/passwd')", "select dblink('x','y')", 'select pg_catalog.now()',
      'select * from generate_series(1,100000000)', "select * from pg_ls_dir('.')", 'select version()', 'select pg_terminate_backend(1)',
    ]) bad(s);
  });

  it('rejects row-locking and unparsable input (fails closed)', () => {
    bad('select * from tsql.products for update');
    bad('select * from tsql.products for share');
    bad('');
    bad('   ');
    bad('selec * frm tsql.products');
    bad("select 1 /* unterminated");
    bad('select ' + 'x,'.repeat(3000) + 'y from tsql.products');
  });

  it('is not fooled by comments or casing', () => {
    bad('SELECT 1; -- harmless\nDROP TABLE tsql.products');
    bad('select * from tsql.products /* x */; /* y */ delete from tsql.products');
    bad('SeLeCt * FrOm Ws_Records');
  });
});
