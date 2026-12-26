#!/usr/bin/env node
"use strict";

/**
 * W2-AGG-01 黑盒回归：生成的聚合 patch 必须保留 Verify 的唯一激活配置。
 * 打包门禁的字段级正反例见 aggregate-config-contract.test.ts。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const AGGREGATE_SCRIPT = join(ROOT, "scripts", "gate", "aggregate.ts");
const AGGREGATE_PATCH = join(ROOT, "packages", "dsh-plugins-all", "cordis.patch.yml");
const VERIFY_PATCH = join(ROOT, "packages", "dsh-verify-isolated", "cordis.patch.yml");

class JsExpression {
  readonly source: string;
  constructor(source: string) {
    this.source = source;
  }
}

const JS_TAG = {
  tag: "tag:yaml.org,2002:js",
  resolve: (source: string) => new JsExpression(source),
};

function readInsertRows(path: string): Array<Record<string, unknown>> {
  const doc = parseDocument(readFileSync(path, "utf8"), { customTags: [JS_TAG] });
  assert.deepEqual(doc.errors, [], `${path} 必须是合法 YAML`);
  const value = doc.toJS() as Array<{ insert: Array<Record<string, unknown>> }>;
  assert.equal(value.length, 1);
  return value[0].insert;
}

test("生成器产物与磁盘一致，且仅 Verify 官方 provider 行保留完整激活配置", () => {
  execFileSync(process.execPath, [AGGREGATE_SCRIPT, "--check"], { cwd: ROOT, stdio: "pipe" });

  const independent = readInsertRows(VERIFY_PATCH).find(
    (row) => row.id === "dsh-verify-isolated-skill-filesystem",
  );
  assert.ok(independent);
  const aggregate = readInsertRows(AGGREGATE_PATCH);
  const verifyRows = aggregate.filter((row) => row.name === "@deepseek-ai/dsh-skill-filesystem");
  assert.equal(verifyRows.length, 1, "聚合包必须恰有一个官方 skill-filesystem provider 行");
  const verify = verifyRows[0];
  assert.equal(verify.id, independent.id);
  const config = verify.config as Record<string, unknown> | undefined;
  assert.ok(config, "聚合 Verify 行缺失 config，官方 provider 将只走默认根且不注册随包 Skill");
  assert.equal(config.providerName, "dsh-verify-isolated");
  assert.equal(config.includeDefaultRoots, false);
  assert.ok(
    config.bundledSkillDir instanceof JsExpression,
    "bundledSkillDir 必须仍是 YAML !!js 表达式",
  );
  assert.equal(
    config.bundledSkillDir.source,
    (independent.config as Record<string, unknown>).bundledSkillDir instanceof JsExpression
      ? (independent.config as { bundledSkillDir: JsExpression }).bundledSkillDir.source
      : undefined,
    "聚合配置必须保留独立 Verify patch 的包身份解析表达式",
  );
  assert.deepEqual(Object.keys(config).sort(), [
    "bundledSkillDir",
    "includeDefaultRoots",
    "providerName",
  ]);

  for (const row of aggregate) {
    if (row === verify) continue;
    assert.deepEqual(Object.keys(row).sort(), ["id", "name"], `${String(row.id)} 不应透传 config`);
  }
});
