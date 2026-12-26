/**
 * W2-AGG-01：聚合 patch 的最小配置契约。
 *
 * 只允许已核实的 Verify 激活行携带配置；其余行仍只投影 id/name。
 * YAML 仅作为数据解析，`!!js` 保留为 TaggedJsExpression，绝不在生成或检查阶段求值。
 */
import { parseDocument } from "yaml";

export const VERIFY_ACTIVATION = {
  child: "dsh-verify-isolated",
  id: "dsh-verify-isolated-skill-filesystem",
  name: "@deepseek-ai/dsh-skill-filesystem",
  providerName: "dsh-verify-isolated",
  bundledSkillDirExpression:
    "process.getBuiltinModule('node:path').join(process.getBuiltinModule('node:path').dirname(process.getBuiltinModule('node:module').createRequire(baseUrl).resolve('@wingsky-1/dsh-verify-isolated/package.json')), 'skills')",
} as const;

export class TaggedJsExpression {
  readonly source: string;

  constructor(source: string) {
    this.source = source;
  }
}

const JS_TAG = {
  tag: "tag:yaml.org,2002:js",
  resolve: (source: string) => new TaggedJsExpression(source),
};

export interface SourcePatchRow {
  id: string;
  name: string;
  config?: unknown;
}

export interface VerifiedAggregateConfig {
  providerName: typeof VERIFY_ACTIVATION.providerName;
  includeDefaultRoots: false;
  bundledSkillDir: TaggedJsExpression;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function parseYaml(text: string, label: string): unknown {
  let doc;
  try {
    doc = parseDocument(text, { customTags: [JS_TAG] });
  } catch (error) {
    throw new Error(`${label}: YAML 解析失败：${messageOf(error)}`);
  }
  const issues = [...doc.errors, ...doc.warnings].map(
    (issue: { message: string }) => issue.message,
  );
  if (issues.length > 0) throw new Error(`${label}: YAML 无效：${issues.join("; ")}`);
  try {
    return doc.toJS();
  } catch (error) {
    throw new Error(`${label}: YAML 转数据失败：${messageOf(error)}`);
  }
}

function insertRowsOf(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length !== 1) {
    throw new Error(`${label}: 顶层必须是仅含一个 insert 段的列表`);
  }
  const patch = value[0];
  if (!isRecord(patch) || Object.keys(patch).length !== 1 || !Array.isArray(patch.insert)) {
    throw new Error(`${label}: insert 段只能包含 insert 列表，不能夹带其他 patch 操作`);
  }
  return patch.insert;
}

/** 解析独立子包 patch；保留原始 config 供白名单投影，不执行其中的 !!js。 */
export function readSourcePatchRows(text: string, child: string): SourcePatchRow[] {
  const rows = insertRowsOf(parseYaml(text, child), child);
  return rows.map((value, index) => {
    const where = `${child} insert[${index}]`;
    if (!isRecord(value)) throw new Error(`${where}: 条目必须是映射`);
    const { id, name } = value;
    if (typeof id !== "string" || id.length === 0) throw new Error(`${where}: id 必须是非空字符串`);
    if (typeof name !== "string" || name.length === 0) {
      throw new Error(`${where}: name 必须是非空字符串`);
    }
    const extras = Object.keys(value).filter((key) => !["id", "name", "config"].includes(key));
    if (extras.length > 0) throw new Error(`${where}: 不支持的字段 ${extras.join(", ")}`);
    const row: SourcePatchRow = { id, name };
    if (Object.hasOwn(value, "config")) row.config = value.config;
    return row;
  });
}

const VERIFY_CONFIG_FIELDS = ["providerName", "includeDefaultRoots", "bundledSkillDir"];
const VERIFY_ROW_FIELDS = ["id", "name", "config"];
const PLAIN_ROW_FIELDS = ["id", "name"];

function configKeyProblems(value: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const key of VERIFY_CONFIG_FIELDS) {
    if (!Object.hasOwn(value, key)) problems.push(`目标条目 config 缺字段 ${key}`);
  }
  for (const key of Object.keys(value)) {
    if (!VERIFY_CONFIG_FIELDS.includes(key)) problems.push(`目标条目 config 含额外字段 ${key}`);
  }
  return problems;
}

function bundledSkillDirProblem(value: Record<string, unknown>): string | undefined {
  if (!Object.hasOwn(value, "bundledSkillDir")) return undefined;
  const bundled = value.bundledSkillDir;
  if (!(bundled instanceof TaggedJsExpression)) return "bundledSkillDir 必须是 YAML !!js 表达式";
  if (bundled.source !== VERIFY_ACTIVATION.bundledSkillDirExpression) {
    return "bundledSkillDir 不是已核实的 Verify 包身份解析表达式";
  }
  return undefined;
}

function configValueProblems(value: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (
    Object.hasOwn(value, "providerName") &&
    value.providerName !== VERIFY_ACTIVATION.providerName
  ) {
    problems.push(`providerName 必须为 ${VERIFY_ACTIVATION.providerName}`);
  }
  if (Object.hasOwn(value, "includeDefaultRoots") && value.includeDefaultRoots !== false) {
    problems.push("includeDefaultRoots 必须显式为 false");
  }
  const bundledProblem = bundledSkillDirProblem(value);
  if (bundledProblem) problems.push(bundledProblem);
  return problems;
}

function checkVerifiedConfig(value: unknown): {
  config?: VerifiedAggregateConfig;
  problems: string[];
} {
  if (!isRecord(value)) return { problems: ["目标条目 config 必须是映射"] };
  const problems = [...configKeyProblems(value), ...configValueProblems(value)];
  if (problems.length > 0) return { problems };
  return {
    config: {
      providerName: VERIFY_ACTIVATION.providerName,
      includeDefaultRoots: false,
      bundledSkillDir: value.bundledSkillDir as TaggedJsExpression,
    },
    problems,
  };
}

function hasReservedIdentity(row: SourcePatchRow): boolean {
  return row.id === VERIFY_ACTIVATION.id || row.name === VERIFY_ACTIVATION.name;
}

function isVerifiedProviderRow(row: SourcePatchRow): boolean {
  return row.id === VERIFY_ACTIVATION.id && row.name === VERIFY_ACTIVATION.name;
}

function assertForeignPlacement(row: SourcePatchRow, child: string, hasConfig: boolean): void {
  if (hasReservedIdentity(row)) {
    throw new Error(
      `${child}/${row.id}: 保留的 Verify 激活条目只能来自 ${VERIFY_ACTIVATION.child}`,
    );
  }
  if (hasConfig) throw new Error(`${child}/${row.id}: 非核实条目不得向聚合透传 config`);
}

function assertVerifyPlacement(row: SourcePatchRow, child: string, hasConfig: boolean): void {
  if (hasConfig) {
    throw new Error(
      `${child}/${row.id}: 仅 ${VERIFY_ACTIVATION.id} -> ${VERIFY_ACTIVATION.name} 可保留配置`,
    );
  }
  if (hasReservedIdentity(row)) {
    throw new Error(
      `${child}/${row.id}: 仅 ${VERIFY_ACTIVATION.id} -> ${VERIFY_ACTIVATION.name} 可保留配置`,
    );
  }
}

/** 生成器唯一入口：只为已核实的子包/id/provider 返回配置，其余配置一律拒绝。 */
export function aggregateConfigFor(
  child: string,
  row: SourcePatchRow,
): VerifiedAggregateConfig | undefined {
  const hasConfig = Object.hasOwn(row, "config");
  if (child !== VERIFY_ACTIVATION.child) {
    assertForeignPlacement(row, child, hasConfig);
    return undefined;
  }
  if (!isVerifiedProviderRow(row)) {
    assertVerifyPlacement(row, child, hasConfig);
    return undefined;
  }
  if (!hasConfig) throw new Error(`${child}/${row.id}: 已核实的 Verify 激活条目缺 config`);
  const checked = checkVerifiedConfig(row.config);
  if (!checked.config) throw new Error(`${child}/${row.id}: ${checked.problems.join("; ")}`);
  return checked.config;
}

function verifyRowProblems(value: Record<string, unknown>, id: string, name: string): string[] {
  const problems: string[] = [];
  if (id !== VERIFY_ACTIVATION.id) {
    problems.push(`Verify provider 条目 id 必须为 ${VERIFY_ACTIVATION.id}`);
  }
  if (name !== VERIFY_ACTIVATION.name) {
    problems.push(`Verify provider 条目 name 必须为 ${VERIFY_ACTIVATION.name}`);
  }
  for (const key of Object.keys(value)) {
    if (!VERIFY_ROW_FIELDS.includes(key)) problems.push(`Verify 条目含额外字段 ${key}`);
  }
  if (!Object.hasOwn(value, "config")) {
    problems.push("Verify 条目缺 config（禁止回退到 provider 默认根）");
    return problems;
  }
  const configProblems = checkVerifiedConfig(value.config).problems.map((p) => `Verify ${p}`);
  problems.push(...configProblems);
  return problems;
}

function plainRowProblems(value: Record<string, unknown>, id: string, index: number): string[] {
  const label = id || `insert[${index}]`;
  const problems: string[] = [];
  for (const key of Object.keys(value)) {
    if (key === "config") problems.push(`非 Verify 条目 ${label} 不得带 config`);
    else if (!PLAIN_ROW_FIELDS.includes(key)) {
      problems.push(`非 Verify 条目 ${label} 含额外字段 ${key}`);
    }
  }
  return problems;
}

function stringField(value: Record<string, unknown>, key: string): string {
  const field = value[key];
  return typeof field === "string" ? field : "";
}

interface RowValidation {
  isVerify: boolean;
  problems: string[];
}

function validateAggregateRow(value: unknown, index: number): RowValidation {
  if (!isRecord(value)) {
    return { isVerify: false, problems: [`聚合 insert[${index}] 必须是映射`] };
  }
  const id = stringField(value, "id");
  const name = stringField(value, "name");
  const problems: string[] = [];
  if (!id) problems.push(`聚合 insert[${index}] 缺非空 id`);
  if (!name) problems.push(`聚合 insert[${index}] 缺非空 name`);
  const isVerify = id === VERIFY_ACTIVATION.id || name === VERIFY_ACTIVATION.name;
  if (isVerify) {
    return { isVerify: true, problems: [...problems, ...verifyRowProblems(value, id, name)] };
  }
  return { isVerify: false, problems: [...problems, ...plainRowProblems(value, id, index)] };
}

/** 打包门禁：对实际 tarball 内的聚合 patch 做字段级校验，返回空数组表示符合契约。 */
export function validateAggregatePatch(text: string): string[] {
  let rows: unknown[];
  try {
    rows = insertRowsOf(parseYaml(text, "聚合 patch"), "聚合 patch");
  } catch (error) {
    return [messageOf(error)];
  }
  const problems: string[] = [];
  let targets = 0;
  for (const [index, value] of rows.entries()) {
    const checked = validateAggregateRow(value, index);
    if (checked.isVerify) targets++;
    problems.push(...checked.problems);
  }
  if (targets === 0) problems.push("缺已核实的 Verify provider 激活条目");
  if (targets > 1) problems.push(`Verify provider 激活条目重复（${targets} 行）`);
  return problems;
}
