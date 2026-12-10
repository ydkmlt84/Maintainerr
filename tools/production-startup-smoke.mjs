import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";

const image = process.argv[2];
if (!image) {
  console.error("Usage: node tools/production-startup-smoke.mjs <image>");
  process.exit(2);
}

const suffix = randomUUID().slice(0, 8);
const containers = [];
const volumes = [
  `maintainerr-smoke-fresh-${suffix}`,
  `maintainerr-smoke-migration-${suffix}`,
];

function docker(args, { allowFailure = false } = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (!allowFailure && result.status !== 0) {
    throw new Error(
      `docker ${args.join(" ")} failed\n${result.stdout}${result.stderr}`,
    );
  }

  return result.stdout.trim();
}

function startContainer(name, volume) {
  containers.push(name);
  docker([
    "run",
    "--detach",
    "--name",
    name,
    "--publish",
    "127.0.0.1::6246",
    "--volume",
    `${volume}:/opt/data`,
    image,
  ]);
}

function containerLogs(name) {
  return docker(["logs", name], { allowFailure: true });
}

async function waitForHealth(name) {
  const portOutput = docker(["port", name, "6246/tcp"]);
  const port = portOutput.split(/\r?\n/, 1)[0].match(/:(\d+)$/)?.[1];
  if (!port)
    throw new Error(`Could not determine published port: ${portOutput}`);

  const deadline = Date.now() + 90_000;
  let lastError;
  while (Date.now() < deadline) {
    const state = docker(["inspect", "--format", "{{.State.Status}}", name], {
      allowFailure: true,
    });
    if (state === "exited" || state === "dead") {
      throw new Error(`${name} stopped during startup\n${containerLogs(name)}`);
    }

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/app/status`, {
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const body = JSON.parse(await response.text());
      if (body.status !== 1) {
        throw new Error(`Unexpected health response: ${JSON.stringify(body)}`);
      }
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  throw new Error(
    `${name} did not become healthy: ${lastError}\n${containerLogs(name)}`,
  );
}

function stopContainer(name) {
  docker(["stop", "--time", "10", name]);
}

function runDatabaseScript(volume, script) {
  return docker([
    "run",
    "--rm",
    "--user",
    "root",
    "--volume",
    `${volume}:/opt/data`,
    "--entrypoint",
    "node",
    image,
    "--eval",
    script,
  ]);
}

function rewindTracearrMigrations(volume) {
  runDatabaseScript(
    volume,
    String.raw`
      const { createRequire } = require('node:module');
      const fromApp = createRequire('/opt/app/apps/server/package.json');
      const Database = fromApp('better-sqlite3');
      const db = new Database('/opt/data/maintainerr.sqlite');
      db.transaction(() => {
        db.exec('ALTER TABLE "settings" DROP COLUMN "overview_analytics_provider"');
        db.exec('ALTER TABLE "collection" DROP COLUMN "ruleEvaluationBlocked"');
        db.exec('ALTER TABLE "settings" DROP COLUMN "tracearr_server_id"');
        db.exec('ALTER TABLE "settings" DROP COLUMN "tracearr_api_key"');
        db.exec('ALTER TABLE "settings" DROP COLUMN "tracearr_url"');
        db.prepare('DELETE FROM "migrations" WHERE "name" IN (?, ?, ?)').run(
          'AddTracearrSettings1788134400000',
          'AddRuleEvaluationBlocked1788134400001',
          'AddOverviewAnalyticsProvider1796688000000',
        );
      })();
      db.close();
    `,
  );
}

function verifyTracearrMigrations(volume) {
  const output = runDatabaseScript(
    volume,
    String.raw`
      const { createRequire } = require('node:module');
      const fromApp = createRequire('/opt/app/apps/server/package.json');
      const Database = fromApp('better-sqlite3');
      const db = new Database('/opt/data/maintainerr.sqlite', { readonly: true });
      const settings = db.prepare('PRAGMA table_info("settings")').all().map((row) => row.name);
      const collections = db.prepare('PRAGMA table_info("collection")').all().map((row) => row.name);
      const migrations = db.prepare('SELECT "name" FROM "migrations" WHERE "name" IN (?, ?, ?)').all(
        'AddTracearrSettings1788134400000',
        'AddRuleEvaluationBlocked1788134400001',
        'AddOverviewAnalyticsProvider1796688000000',
      ).map((row) => row.name);
      const valid = ['tracearr_url', 'tracearr_api_key', 'tracearr_server_id'].every((name) => settings.includes(name))
        && settings.includes('overview_analytics_provider')
        && collections.includes('ruleEvaluationBlocked')
        && migrations.length === 3;
      db.close();
      if (!valid) process.exit(1);
      console.log('Tracearr migrations verified');
    `,
  );

  if (!output.includes("Tracearr migrations verified")) {
    throw new Error(`Migration verification failed: ${output}`);
  }
}

try {
  for (const volume of volumes) docker(["volume", "create", volume]);

  const freshContainer = `maintainerr-smoke-fresh-${suffix}`;
  startContainer(freshContainer, volumes[0]);
  await waitForHealth(freshContainer);
  console.log("Fresh database startup and health check passed");
  stopContainer(freshContainer);

  const migrationSeed = `maintainerr-smoke-migration-seed-${suffix}`;
  startContainer(migrationSeed, volumes[1]);
  await waitForHealth(migrationSeed);
  stopContainer(migrationSeed);
  rewindTracearrMigrations(volumes[1]);

  const migrationContainer = `maintainerr-smoke-migration-${suffix}`;
  startContainer(migrationContainer, volumes[1]);
  await waitForHealth(migrationContainer);
  stopContainer(migrationContainer);
  verifyTracearrMigrations(volumes[1]);
  console.log("Existing database migration startup and health check passed");
} finally {
  for (const container of containers.reverse()) {
    docker(["rm", "--force", container], { allowFailure: true });
  }
  for (const volume of volumes) {
    docker(["volume", "rm", "--force", volume], { allowFailure: true });
  }
}
