import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddOverviewAnalyticsProvider1796688000000 implements MigrationInterface {
  name = 'AddOverviewAnalyticsProvider1796688000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" ADD COLUMN "overview_analytics_provider" varchar NOT NULL DEFAULT ('auto')`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" DROP COLUMN "overview_analytics_provider"`,
    )
  }
}
