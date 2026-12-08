import { DataSource } from 'typeorm'
import { AddTracearrSettings1788134400000 } from './1788134400000-AddTracearrSettings'

describe('AddTracearrSettings1788134400000', () => {
  let dataSource: DataSource

  beforeEach(async () => {
    dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
    })
    await dataSource.initialize()
    await dataSource.query(
      'CREATE TABLE "settings" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, "applicationTitle" varchar)',
    )
  })

  afterEach(async () => dataSource.destroy())

  it('adds optional Tracearr settings without changing existing data', async () => {
    await dataSource.query(
      `INSERT INTO "settings" ("applicationTitle") VALUES ('Custom Maintainerr')`,
    )
    const runner = dataSource.createQueryRunner()
    const migration = new AddTracearrSettings1788134400000()

    await migration.up(runner)

    const columns = (await runner.query('PRAGMA table_info("settings")')) as {
      name: string
      notnull: number
    }[]
    expect(
      columns.filter((column) => column.name.startsWith('tracearr_')),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'tracearr_url', notnull: 0 }),
        expect.objectContaining({ name: 'tracearr_api_key', notnull: 0 }),
        expect.objectContaining({ name: 'tracearr_server_id', notnull: 0 }),
      ]),
    )
    expect(
      await runner.query('SELECT "applicationTitle" FROM "settings"'),
    ).toEqual([{ applicationTitle: 'Custom Maintainerr' }])

    await migration.down(runner)
    const remaining = (await runner.query('PRAGMA table_info("settings")')) as {
      name: string
    }[]
    expect(remaining.map((column) => column.name)).toEqual([
      'id',
      'applicationTitle',
    ])
    await runner.release()
  })
})
