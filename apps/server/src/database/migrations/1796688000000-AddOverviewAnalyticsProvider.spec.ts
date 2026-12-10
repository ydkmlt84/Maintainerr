import { DataSource } from 'typeorm'
import { AddOverviewAnalyticsProvider1796688000000 } from './1796688000000-AddOverviewAnalyticsProvider'

describe('AddOverviewAnalyticsProvider1796688000000', () => {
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

  it('defaults existing installations to Auto and is reversible', async () => {
    await dataSource.query(
      `INSERT INTO "settings" ("applicationTitle") VALUES ('Existing')`,
    )
    const runner = dataSource.createQueryRunner()
    const migration = new AddOverviewAnalyticsProvider1796688000000()

    await migration.up(runner)

    expect(
      await runner.query(
        'SELECT "overview_analytics_provider" FROM "settings"',
      ),
    ).toEqual([{ overview_analytics_provider: 'auto' }])

    await migration.down(runner)
    const columns = (await runner.query('PRAGMA table_info("settings")')) as {
      name: string
    }[]
    expect(columns.map((column) => column.name)).not.toContain(
      'overview_analytics_provider',
    )
    await runner.release()
  })
})
