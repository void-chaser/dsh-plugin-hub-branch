// Independent read-only packaged client verification for Round 14 (B3).
// Adapted from research/notifier/round-13/windows/r13-lead-dom.cjs without modifying the original.
// Verifies actual packaged lib/client.js from both R13 (ABB2) and R14 (ABB3) tarballs/worktrees
// across all 9 fixed scenarios (4 failing B3 cases + 5 passing controls).
// Exit code is decided strictly by R14 (all 9 cases must pass).
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const vm = require("node:vm");

assert.equal(process.permission.has("net"), false);
assert.equal(process.permission.has("fs.write"), false);

const hubRoot = resolve(__dirname, "../../../../../..");
const r13ClientPath = resolve(hubRoot, "worktrees/r13-notifier-b2/packages/dsh-notifier/lib/client.js");
const r14ClientPath = resolve(hubRoot, "worktrees/r14-notifier-b3/packages/dsh-notifier/lib/client.js");
const r14PkgDir = resolve(hubRoot, "worktrees/r14-notifier-b3/packages/dsh-notifier/lib/client.js");

const deps = createRequire(r14PkgDir);
const { Window } = deps("happy-dom");
const win = new Window({
  settings: {
    disableJavaScriptEvaluation: true,
    disableCSSFileLoading: true,
    disableJavaScriptFileLoading: true,
    disableIframePageLoading: true,
  },
});
global.window = win;
global.document = win.document;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = deps("react");
const { render, act, fireEvent, cleanup } = deps("@testing-library/react");

const epoch = new Date(2026, 0, 1, 10).getTime();
const inputs = [
  {
    label: "r13-abb2-packaged",
    path: r13ClientPath,
    sha256: "20072b43c7bb07e56f8685db182b81636b47c8755a4b37778efcc620340ab980",
    decideExit: false,
  },
  {
    label: "r14-abb3-packaged",
    path: r14ClientPath,
    sha256: process.env.R14_CLIENT_SHA256 || "c7f0e845b4ddc13e62775554625a5017aac6d78e6710f429e0e4c279348c7e0f",
    decideExit: true,
  },
];

// Optional override: read extracted tarball client.js files if passed via args: --r13-file <p> --r14-file <p>
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  if (argv[i] === "--r13-file" && argv[i + 1]) inputs[0].path = resolve(argv[i + 1]);
  if (argv[i] === "--r14-file" && argv[i + 1]) inputs[1].path = resolve(argv[i + 1]);
  if (argv[i] === "--r14-sha256" && argv[i + 1]) inputs[1].sha256 = argv[i + 1];
}

const scenarios = [
  { name: "H-16-17-19", group: "control", clicks: [0, 17000], archive: [16000, 19000] },
  { name: "S-ok-failed", group: "control", clicks: [0], archive: [100], held: true },
  { name: "S-failed-ok", group: "control", clicks: [0], archive: [100], held: true, reverse: true },
  { name: "window-200", group: "control", clicks: [0], archive: [10000], full: true },
  { name: "overlap-9s-each", group: "B3-1", clicks: [0, 8000], archive: [9000, 17000] },
  { name: "H-16-15-17", group: "B3-2", clicks: [0, 15000], archive: [16000, 17000] },
  { name: "fast-control", group: "control", clicks: [0], archive: [0] },
  { name: "prefetch-failed-fast", group: "B3-3", clicks: [0], archive: [0], fail: true },
  {
    name: "prefetch-and-first-read-failed",
    group: "B3-3",
    clicks: [0],
    archive: [100],
    fail: true,
    failFirst: true,
  },
];

const channel = "webhook:wh-slow";
const reason = { code: "reasonWebhookHttp", params: { status: 500 }, detail: "synthetic-500" };
function row(ts, status) {
  const delivery = { channelId: channel, status };
  if (status === "failed") delivery.reason = reason;
  return {
    ts,
    kind: "test",
    title: "DSH：测试通知",
    message: "通知链路工作正常（此通知来自测试按钮）",
    channels: [delivery],
  };
}

async function check(code, s) {
  let now = 0,
    id = 0,
    renderer,
    plugin,
    release,
    dict,
    failed = false,
    firstAutoVisibleMs = null;
  const timers = new Map(),
    disposers = [],
    posts = [],
    reads = [],
    statuses = [];
  const initial = s.reverse ? "failed" : "ok";
  const terminal = s.reverse ? "ok" : "failed";
  const old = s.full ? Array.from({ length: 200 }, (_, i) => row(epoch - (200 - i) * 1000, "ok")) : [];
  const archived = () =>
    posts.flatMap((t, i) =>
      s.archive[i] <= now ? [row(epoch + t, i === s.clicks.length - 1 ? terminal : initial)] : [],
    );
  const records = () => old.concat(archived()).slice(-200);
  const response = (fields) => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, ...fields }),
  });

  async function fetch(url, init = {}) {
    switch (url) {
      case "/api/dsh-notifier/config":
        return response({
          user: {},
          writable: true,
          revision: 1,
          effective: {
            channels: [
              {
                id: "wh-slow",
                type: "webhook",
                name: "SlowHook",
                url: "http://127.0.0.1:1/slow/2000",
                preset: "custom",
                auth: "none",
                enabled: true,
                timeoutSec: s.archive[0] > 10000 ? 20 : 10,
              },
            ],
          },
        });
      case "/api/dsh-notifier/diagnostics":
        return response({ capabilities: { host: null } });
      case "/api/dsh-notifier/kinds":
        return response({ kinds: [] });
      case "/api/dsh-notifier/health":
        return response({ platform: "win32" });
      case "/api/dsh-notifier/test":
        assert.equal(init.method, "POST");
        posts.push(now);
        return response({ sseConnections: 1 });
      case "/api/dsh-notifier/history":
        reads.push(now);
        if (s.fail && reads.length === 2 && !posts.length) {
          failed = true;
          throw Error("simulated prefetch failure");
        }
        if (s.failFirst && reads.length === 3 && posts.length === 1) {
          throw Error("simulated read failure");
        }
        return response({ records: records() });
      case "/api/dsh-notifier/status": {
        statuses.push(now);
        const count = archived().length;
        const lastStatus = count === s.clicks.length ? terminal : initial;
        const lastTs = epoch + (count ? s.archive[count - 1] : -10000);
        const snapshot = response({
          channels: {
            [channel]: {
              lastTs,
              lastStatus,
              failStreak: lastStatus === "failed" ? 1 : 0,
              ...(lastStatus === "failed" ? { lastError: reason } : {}),
            },
          },
        });
        if (s.held && statuses.length === 1) {
          return new Promise((r) => {
            release = () => r(snapshot);
          });
        }
        return snapshot;
      }
      default:
        throw Error("unexpected route: " + url);
    }
  }

  const setTimeout = (fn, ms) => {
    timers.set(++id, [now + ms, fn]);
    return id;
  };
  const clearTimeout = (key) => timers.delete(key);

  win.__ModuleLoader__ = {
    load(mod) {
      plugin = mod.factory((name) => {
        assert.equal(name, "react");
        return React;
      });
    },
  };
  vm.runInNewContext(
    code,
    {
      window: win,
      document: win.document,
      localStorage: win.localStorage,
      EventSource: class {
        close() {}
      },
      AbortController,
      fetch,
      setTimeout,
      clearTimeout,
      Date: class extends Date {
        static now() {
          return epoch + now;
        }
      },
      console,
    },
    { timeout: 2000 },
  );

  const slots = {
    inject: (_, fn) => fn(),
    register: (_, fn) => {
      renderer = fn;
      return () => {};
    },
  };
  const locale = {
    register: (_, d) => {
      dict = d.zh;
    },
    bind: () => (k, params) =>
      (dict[k] ?? k).replace(/\{(\w+)\}/g, (raw, key) => params?.[key] ?? raw),
  };
  const flush = async () => {
    for (let i = 0; i < 32; i++) await Promise.resolve();
  };
  const run = async (fn) =>
    act(async () => {
      fn();
      await flush();
    });

  let view;
  const rows = () => [...view.container.querySelectorAll(".dn-set-historyItem")].map((x) => x.textContent);
  const trackVisible = () => {
    if (firstAutoVisibleMs !== null || posts.length < s.clicks.length) return;
    const cur = rows();
    const wantLen = Math.min(10, old.length + s.clicks.length);
    const wantWord = terminal === "failed" ? "投递失败" : "已投递";
    if (
      cur.length === wantLen &&
      cur[0]?.includes(wantWord) &&
      cur[0]?.includes(channel) &&
      (terminal !== "failed" || cur[0]?.includes("HTTP 500")) &&
      (!s.full || cur[0]?.includes("10:00:00")) &&
      (s.clicks.length < 2 || cur[1]?.includes("已投递"))
    ) {
      firstAutoVisibleMs = now;
    }
  };

  async function advance(target) {
    for (;;) {
      const pair = [...timers].sort((a, b) => a[1][0] - b[1][0])[0];
      if (!pair || pair[1][0] > target) break;
      timers.delete(pair[0]);
      now = pair[1][0];
      await run(pair[1][1]);
      trackVisible();
    }
    now = target;
  }

  try {
    plugin.apply({ get: (n) => ({ slots, locale })[n], effect: (fn) => disposers.push(fn()) });
    view = render(renderer());
    await act(flush);
    const click = (text) =>
      run(() =>
        fireEvent.click(
          [...view.container.querySelectorAll("button")].find((x) => x.textContent.trim() === text),
        ),
      );
    const tone = () => view.container.querySelector(".dsu-status")?.getAttribute("data-dsu-tone");
    await click("通知记录");
    for (const t of s.clicks) {
      await advance(t);
      await click("发送测试通知");
      trackVisible();
    }
    const observeEnd = s.clicks.at(-1) + 18000;
    await advance(observeEnd);
    const auto = rows();
    const lastGet = reads.at(-1);
    const statusReads = statuses.slice();
    await click("通知频道");
    const prior = tone();
    if (s.held) await run(release);
    const after = tone();
    const badge = !!view.container.querySelector(".dn-ch-failBadge");
    const statusText = view.container.querySelector(".dn-ch-statusTxt")?.textContent;
    assert.ok(statusText && ["ok", "err"].includes(after));
    const statusOK =
      after === (terminal === "failed" ? "err" : "ok") &&
      badge === (terminal === "failed") &&
      statusText.includes(terminal === "failed" ? "最近投递失败" : "最近投递成功") &&
      (!s.held || prior === after);
    await click("通知记录");
    await click("刷新");
    const manual = rows();
    assert.deepEqual(posts, s.clicks);
    assert.equal(manual.length, Math.min(10, old.length + s.clicks.length));
    assert.ok(manual[0].includes(terminal === "failed" ? "投递失败" : "已投递"));
    if (s.fail) assert.equal(failed, true);
    const historyOK = JSON.stringify(auto) === JSON.stringify(manual);
    const stoppedOK = lastGet <= observeEnd;
    assert.ok(manual[0].includes(channel));
    if (terminal === "failed") assert.ok(manual[0].includes("HTTP 500"));
    if (posts.length === 2) assert.ok(manual[1].includes("已投递"));
    const passed = historyOK && statusOK && stoppedOK;
    console.log(
      JSON.stringify({
        case: s.name,
        group: s.group,
        passed,
        posts,
        archive: s.archive,
        observeEnd,
        firstAutoVisibleMs,
        lastGet,
        stoppedOK,
        readsCount: reads.length,
        reads,
        statusReads,
        auto: auto.length,
        manual: manual.length,
        prior,
        after,
        badge,
        historyOK,
        statusOK,
        statusText,
        autoTop: auto[0],
      }),
    );
    return passed;
  } finally {
    cleanup();
    for (const dispose of disposers.reverse()) dispose();
    timers.clear();
  }
}

(async () => {
  let r14RunCount = 0;
  let r14PassCount = 0;
  for (const input of inputs) {
    const code = readFileSync(input.path, "utf8");
    const actualHash = createHash("sha256").update(code).digest("hex");
    assert.equal(actualHash, input.sha256, `hash mismatch for ${input.label}`);
    console.log(input.label, input.path, actualHash);
    let pass = 0;
    for (const scenario of scenarios) {
      const ok = await check(code, scenario);
      if (ok) pass += 1;
      if (input.decideExit) {
        r14RunCount += 1;
        if (ok) r14PassCount += 1;
        else process.exitCode = 1;
      }
    }
    console.log(`SUMMARY ${input.label}: ${pass}/${scenarios.length} passed`);
  }
  assert.equal(r14RunCount, scenarios.length, "R14 must run all 9 scenarios");
  if (r14PassCount !== scenarios.length) process.exitCode = 1;
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 2;
  })
  .finally(() => win.close());
