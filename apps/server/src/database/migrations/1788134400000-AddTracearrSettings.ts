import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddTracearrSettings1788134400000 implements MigrationInterface {
  name = 'AddTracearrSettings1788134400000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" ADD COLUMN "tracearr_url" varchar`,
    )
    await queryRunner.query(
      `ALTER TABLE "settings" ADD COLUMN "tracearr_api_key" varchar`,
    )
    await queryRunner.query(
      `ALTER TABLE "settings" ADD COLUMN "tracearr_server_id" varchar`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "settings" DROP COLUMN "tracearr_server_id"`,
    )
    await queryRunner.query(
      `ALTER TABLE "settings" DROP COLUMN "tracearr_api_key"`,
    )
    await queryRunner.query(`ALTER TABLE "settings" DROP COLUMN "tracearr_url"`)
  }
}
