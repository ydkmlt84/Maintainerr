import { DataSource } from 'typeorm'
import { AddRuleEvaluationBlocked1788134400001 } from './1788134400001-AddRuleEvaluationBlocked'

describe('AddRuleEvaluationBlocked1788134400001', () => {
  let dataSource: DataSource

  beforeEach(async () => {
    dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
    })
    await dataSource.initialize()
    await dataSource.query(
      'CREATE TABLE "collection" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, "title" varchar NOT NULL)',
    )
    await dataSource.query(
      'CREATE TABLE "rule_group" ("id" integer PRIMARY KEY, "collectionId" integer)',
    )
    await dataSource.query(
      'CREATE TABLE "rules" ("id" integer PRIMARY KEY, "ruleGroupId" integer, "ruleJson" varchar NOT NULL)',
    )
  })

  afterEach(async () => dataSource.destroy())

  it('adds the safety marker without changing existing collections', async () => {
    await dataSource.query(
      `INSERT INTO "collection" ("title") VALUES ('Tracearr'), ('Native')`,
    )
    await dataSource.query(
      `INSERT INTO "rule_group" ("id", "collectionId") VALUES (1, 1), (2, 2)`,
    )
    await dataSource.query(
      `INSERT INTO "rules" ("id", "ruleGroupId", "ruleJson") VALUES
       (1, 1, '{"firstVal":[7,3],"lastVal":null}'),
       (2, 2, '{"firstVal":[0,3],"lastVal":null}')`,
    )
    const runner = dataSource.createQueryRunner()
    const migration = new AddRuleEvaluationBlocked1788134400001()

    await migration.up(runner)

    expect(
      await runner.query(
        'SELECT "title", "ruleEvaluationBlocked" FROM "collection"',
      ),
    ).toEqual([
      { title: 'Tracearr', ruleEvaluationBlocked: 1 },
      { title: 'Native', ruleEvaluationBlocked: 0 },
    ])

    await migration.down(runner)
    const columns = (await runner.query('PRAGMA table_info("collection")')) as {
      name: string
    }[]
    expect(columns.map((column) => column.name)).toEqual(['id', 'title'])
    await runner.release()
  })
})
