import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddRuleEvaluationBlocked1788134400001 implements MigrationInterface {
  name = 'AddRuleEvaluationBlocked1788134400001'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collection" ADD COLUMN "ruleEvaluationBlocked" boolean NOT NULL DEFAULT (0)`,
    )
    await queryRunner.query(`
      UPDATE "collection"
      SET "ruleEvaluationBlocked" = 1
      WHERE "id" IN (
        SELECT "rule_group"."collectionId"
        FROM "rule_group"
        INNER JOIN "rules" ON "rules"."ruleGroupId" = "rule_group"."id"
        WHERE json_extract("rules"."ruleJson", '$.firstVal[0]') = 7
           OR json_extract("rules"."ruleJson", '$.lastVal[0]') = 7
      )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "collection" DROP COLUMN "ruleEvaluationBlocked"`,
    )
  }
}
