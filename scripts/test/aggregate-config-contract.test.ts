#!/usr/bin/env node
"use strict";

/** W2-AGG-01：聚合配置白名单投影与打包字段契约的正反例。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TaggedJsExpression,
  VERIFY_ACTIVATION,
  aggregateConfigFor,
  readSourcePatchRows,
  validateAggregatePatch,
} from "../lib/aggregate-config-contract.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PATCH = readFileSync(join(ROOT, "packages", "dsh-plugins-all", "cordis.patch.yml"), "utf8");
const VERIFY_HEAD = "    - id: dsh-verify-isolated-skill-filesystem\n";
const VERIFY_BLOCK = PATCH.slice(PATCH.indexOf(VERIFY_HEAD));

function changed(from: string, to: string): string {
  assert.ok(PATCH.includes(from), `夹具应包含待变异片段：${from}`);
  return PATCH.replace(from, to);
}

function rejected(patch: string, reason: RegExp): void {
  const problems = validateAggregatePatch(patch);
  assert.ok(problems.length > 0, "变异后的聚合 patch 必须被拒绝");
  assert.ok(
    problems.some((problem) => reason.test(problem)),
    `应诊断 ${reason}，实际：${problems.join("; ")}`,
  );
}

test("正例：正式生成器输出通过字段契约，普通行保持无 config", () => {
  assert.deepEqual(validateAggregatePatch(PATCH), []);
  for (const id of ["dsh-mcp-manager", "dsh-notifier", "dsh-provider-usage"]) {
    assert.ok(PATCH.includes(`    - id: ${id}\n      name: '@wingsky-1/${id}'\n    - id:`));
  }
  assert.equal(PATCH.split(VERIFY_HEAD).length - 1, 1);
  assert.ok(!/providerName[\s\S]*providerName/.test(PATCH));
});

test("拒绝：修复前聚合原样（Verify 缺 config）", () => {
  const old = PATCH.slice(0, PATCH.indexOf("\n      config:")) + "\n";
  assert.ok(!old.includes("providerName"));
  rejected(old, /Verify 条目缺 config/);
});

test("拒绝：providerName 漂移、includeDefaultRoots 不是显式 false", () => {
  rejected(
    changed("providerName: dsh-verify-isolated", "providerName: another-provider"),
    /providerName 必须为/,
  );
  rejected(changed("includeDefaultRoots: false", "includeDefaultRoots: true"), /显式为 false/);
  rejected(changed("        includeDefaultRoots: false\n", ""), /缺字段 includeDefaultRoots/);
  rejected(changed("includeDefaultRoots: false", 'includeDefaultRoots: "false"'), /显式为 false/);
});

test("拒绝：bundledSkillDir 必须仍是已核实的 !!js 表达式", () => {
  rejected(
    changed(
      "resolve('@wingsky-1/dsh-verify-isolated/package.json')",
      "resolve('@wingsky-1/dsh-mcp-manager/package.json')",
    ),
    /不是已核实的 Verify 包身份解析表达式/,
  );
  rejected(changed("bundledSkillDir: !!js ", "bundledSkillDir: "), /必须是 YAML !!js 表达式/);
  rejected(changed("bundledSkillDir: !!js ", "bundledSkillDir: !!str "), /必须是 YAML !!js 表达式/);
});

test("拒绝：激活配置多字段、未知配置与普通插件透传 config", () => {
  rejected(
    changed(
      "        includeDefaultRoots: false\n",
      "        includeDefaultRoots: false\n        includeUserRoots: true\n",
    ),
    /含额外字段 includeUserRoots/,
  );
  rejected(
    changed(
      "      name: '@wingsky-1/dsh-mcp-manager'\n",
      "      name: '@wingsky-1/dsh-mcp-manager'\n      config:\n        enabled: false\n",
    ),
    /非 Verify 条目 dsh-mcp-manager 不得带 config/,
  );
  rejected(changed(VERIFY_HEAD, `${VERIFY_HEAD}      disabled: false\n`), /含额外字段 disabled/);
});

test("拒绝：Verify provider 缺失、重复或身份被替换", () => {
  rejected(PATCH.replace(VERIFY_BLOCK, ""), /缺已核实的 Verify provider/);
  rejected(`${PATCH}${VERIFY_BLOCK}`, /激活条目重复（2 行）/);
  rejected(
    changed(VERIFY_HEAD, "    - id: dsh-not-the-provider\n"),
    /条目 id 必须为 dsh-verify-isolated-skill-filesystem/,
  );
  rejected(
    changed(
      "      name: '@deepseek-ai/dsh-skill-filesystem'\n",
      "      name: '@wingsky-1/dsh-other-provider'\n",
    ),
    /条目 name 必须为 @deepseek-ai\/dsh-skill-filesystem/,
  );
});

test("拒绝：不可解析 YAML、未知 tag、夹带其他顶层 patch 操作", () => {
  assert.ok(
    validateAggregatePatch("- insert:\n    - id: [unterminated\n")[0].includes("YAML 无效"),
  );
  rejected(changed("bundledSkillDir: !!js ", "bundledSkillDir: !!unknown "), /YAML 无效/);
  assert.doesNotThrow(() => validateAggregatePatch(PATCH));
  assert.ok(
    validateAggregatePatch(`${PATCH}- delete:\n    - id: dsh-notifier\n`).some((problem) =>
      problem.includes("仅含一个 insert 段"),
    ),
  );
  assert.ok(validateAggregatePatch("").length > 0);
});

test("生成器白名单：只投影真实 Verify provider 行，且不倒求值 !!js", () => {
  const rows = readSourcePatchRows(PATCH, "fixture");
  const verify = rows.find((row) => row.id === VERIFY_ACTIVATION.id);
  assert.ok(verify);
  const config = aggregateConfigFor(VERIFY_ACTIVATION.child, verify);
  assert.ok(config);
  assert.equal(config.providerName, "dsh-verify-isolated");
  assert.equal(config.includeDefaultRoots, false);
  assert.ok(config.bundledSkillDir instanceof TaggedJsExpression);
  assert.equal(config.bundledSkillDir.source, VERIFY_ACTIVATION.bundledSkillDirExpression);
  assert.deepEqual(Object.keys(config), ["providerName", "includeDefaultRoots", "bundledSkillDir"]);

  for (const row of rows.filter((item) => item.id !== VERIFY_ACTIVATION.id)) {
    assert.equal(aggregateConfigFor(VERIFY_ACTIVATION.child, row), undefined);
  }
});

test("生成器白名单：普通子包 config 不复制，冒充 Verify 或激活配置不完整即报错", () => {
  const rows = readSourcePatchRows(PATCH, "fixture");
  const verify = rows.find((row) => row.id === VERIFY_ACTIVATION.id);
  assert.ok(verify);
  const plain = { id: "dsh-mcp-manager", name: "@wingsky-1/dsh-mcp-manager" };
  assert.equal(aggregateConfigFor("dsh-mcp-manager", plain), undefined);
  assert.throws(
    () => aggregateConfigFor("dsh-mcp-manager", { ...plain, config: { enabled: false } }),
    /非核实条目不得向聚合透传 config/,
  );
  assert.throws(
    () => aggregateConfigFor("dsh-mcp-manager", { ...verify }),
    /只能来自 dsh-verify-isolated/,
  );
  assert.throws(
    () => aggregateConfigFor(VERIFY_ACTIVATION.child, { id: verify.id, name: verify.name }),
    /已核实的 Verify 激活条目缺 config/,
  );
  assert.throws(
    () =>
      aggregateConfigFor(VERIFY_ACTIVATION.child, {
        ...verify,
        config: {
          providerName: "another-provider",
          includeDefaultRoots: false,
          bundledSkillDir: new TaggedJsExpression(VERIFY_ACTIVATION.bundledSkillDirExpression),
        },
      }),
    /providerName 必须为 dsh-verify-isolated/,
  );
  assert.throws(
    () => aggregateConfigFor(VERIFY_ACTIVATION.child, { ...verify, id: "dsh-verify-extra" }),
    /仅 dsh-verify-isolated-skill-filesystem -> @deepseek-ai\/dsh-skill-filesystem 可保留配置/,
  );
});

test("生成器解析：源 patch 注释/格式不进入数据；畸形源 fail-loud", () => {
  assert.throws(
    () => readSourcePatchRows("- insert:\n    - id: a\n      name: b\n      extra: 1\n", "fixture"),
    /不支持的字段 extra/,
  );
  assert.throws(
    () => readSourcePatchRows("- insert: []\n- delete: []\n", "fixture"),
    /顶层必须是仅含一个 insert 段/,
  );
  assert.throws(
    () =>
      readSourcePatchRows("- insert:\n    - id: a\n      name: !!js 'unterminated\n", "fixture"),
    /YAML/,
  );
  const rows = readSourcePatchRows(
    "# comment\n- insert:\n    - {id: one, name: '@scope/one', config: {enabled: false}}\n",
    "fixture",
  );
  assert.deepEqual(rows, [{ id: "one", name: "@scope/one", config: { enabled: false } }]);
});
