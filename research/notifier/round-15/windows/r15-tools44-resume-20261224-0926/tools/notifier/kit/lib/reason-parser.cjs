'use strict';
// R14 Notifier structured delivery reason & localized history DOM parser.
// Strictly aligns with:
//   - worktrees/r14-notifier-b3/packages/dsh-notifier/src/server/stores/impl/history/type.ts
//   - worktrees/r14-notifier-b3/packages/dsh-notifier/src/server/shared/reason.ts
//   - worktrees/r14-notifier-b3/packages/dsh-notifier/src/client/locales.ts
//   - worktrees/r14-notifier-b3/packages/dsh-notifier/src/client/settings/panes/history.tsx
//   - worktrees/r14-notifier-b3/packages/dsh-notifier/src/client/settings/parts/rows.tsx
// Keeps structured backend reason facts strictly separate from localized frontend display strings.

const LOCALE_REASON_TEMPLATES = Object.freeze({
  reasonLegacy: ['升级前的记录', 'Recorded before upgrade'],
  reasonUnknown: ['原因未知（未能识别这条记录）', 'Reason unknown (unrecognized record)'],
  reasonSkipConfig: [
    '弹窗与声音都已关闭，本次没有可投递的内容',
    'Popup and sound are both off — nothing to deliver this time',
  ],
  reasonSkipEnvironment: [
    '本机没有可用的通知通道（缺系统通知工具或音频播放器），本次未发出',
    'No usable notification channel on this host (no system notifier or audio player); nothing was sent',
  ],
  reasonSystemPopupFailed: ['系统通知命令执行失败（{bin}）', 'System notification command failed ({bin})'],
  reasonSystemSoundFailed: ['提示音播放命令执行失败（{bin}）', 'Sound playback command failed ({bin})'],
  reasonSystemToastScriptMissing: [
    '插件自带的 Windows 通知脚本缺失（打包缺陷），本次未发出',
    "The plugin's bundled Windows notification script is missing (packaging defect); nothing was sent",
  ],
  reasonSystemToneUnwritable: [
    '系统提示音无法写入临时目录，本次未发声',
    'Could not write the synthesized tone to the temp directory; nothing was played',
  ],
  reasonBarkRequestFailed: ['Bark 请求失败（网络或超时）', 'Bark request failed (network or timeout)'],
  reasonBarkHttp: ['Bark 服务返回 HTTP {status}', 'Bark server returned HTTP {status}'],
  reasonBarkRejected: ['Bark 拒绝这次推送（业务码 {code}）', 'Bark rejected this push (business code {code})'],
  reasonBarkBodyUnreadable: [
    'Bark 响应体读取失败（推送可能已经发出）',
    'Could not read the Bark response body (the push may have gone through)',
  ],
  reasonWebhookTemplateInvalid: [
    'Webhook 模板渲染失败（模板不是合法 JSON）',
    'Webhook template rendering failed (template is not valid JSON)',
  ],
  reasonWebhookRequestFailed: [
    'Webhook 请求失败（网络或超时）',
    'Webhook request failed (network or timeout)',
  ],
  reasonWebhookHttp: [
    'Webhook 目标返回 HTTP {status}',
    'Webhook target returned HTTP {status}',
  ],
  reasonUnknownTarget: ['未知的投递目标类型（{kind}）', 'Unknown delivery target type ({kind})'],
  reasonChannelThrew: ['投递出口内部错误', 'Delivery channel raised an internal error'],
  reasonThrottled: [
    '距上一条不足 1 秒，本次未投递（结论见上一条记录）',
    'Less than 1s since the previous one; not delivered (see the previous record)',
  ],
  reasonDispatchCanceled: [
    '插件卸载时这条还在排队，未投递',
    'Still queued when the plugin was unloaded; not delivered',
  ],
});

const STATUS_TEXT_MAP = new Map([
  ['已投递', 'ok'],
  ['Delivered', 'ok'],
  ['投递失败', 'failed'],
  ['Failed', 'failed'],
  ['未发出', 'skipped'],
  ['Not sent', 'skipped'],
]);

const DETAIL_TOGGLE_LABELS = new Set(['来自宿主原文', 'Raw host output']);
const SUPPRESSED_LABELS = new Set(['免打扰拦截未发出', 'Suppressed by do-not-disturb']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Validates that a backend ChannelDelivery.reason conforms to R14 DeliverReason:
 * { code: string, params?: Record<string, string|number>, detail?: string }
 */
function isValidDeliverReason(reason) {
  if (!isPlainObject(reason)) return false;
  if (typeof reason.code !== 'string' || reason.code.trim().length === 0) return false;
  if (reason.params !== undefined) {
    if (!isPlainObject(reason.params)) return false;
    for (const v of Object.values(reason.params)) {
      if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) return false;
    }
  }
  if (reason.detail !== undefined && typeof reason.detail !== 'string') return false;
  return true;
}

/**
 * Canonical serialization for structured reason objects (order-independent params).
 */
function canonicalReasonKey(reason) {
  if (reason === undefined || reason === null) return '';
  if (!isPlainObject(reason)) return `INVALID:${String(reason)}`;
  const params = isPlainObject(reason.params)
    ? Object.keys(reason.params)
        .sort()
        .map((k) => `${k}=${String(reason.params[k])}`)
        .join(',')
    : '';
  const detail = typeof reason.detail === 'string' ? reason.detail : '';
  return `${reason.code}|${params}|${detail}`;
}

/**
 * Validates a backend ChannelDelivery entry against expected semantic failure kind:
 *   - expectKind: 'ok' | 'http500' | 'timeout' | 'skipped'
 */
function validateBackendDeliveryReason(delivery, expectKind) {
  if (!isPlainObject(delivery)) {
    return { ok: false, code: 'backend-delivery-missing' };
  }
  if (expectKind === 'ok') {
    if (delivery.status !== 'ok') {
      return { ok: false, code: `backend-status-not-ok:${delivery.status}` };
    }
    if (delivery.reason !== undefined && delivery.reason !== null) {
      return { ok: false, code: 'backend-ok-delivery-must-not-have-reason' };
    }
    return { ok: true };
  }
  if (expectKind === 'skipped') {
    if (delivery.status !== 'skipped') {
      return { ok: false, code: `backend-status-not-skipped:${delivery.status}` };
    }
    if (delivery.reason !== undefined && !isValidDeliverReason(delivery.reason)) {
      return { ok: false, code: 'backend-reason-not-structured' };
    }
    return { ok: true };
  }
  if (delivery.status !== 'failed') {
    return { ok: false, code: `backend-status-not-failed:${delivery.status}` };
  }
  if (!isValidDeliverReason(delivery.reason)) {
    return { ok: false, code: 'backend-reason-not-structured' };
  }
  if (expectKind === 'http500') {
    if (delivery.reason.code !== 'reasonWebhookHttp') {
      return { ok: false, code: `backend-reason-code-mismatch:expected-reasonWebhookHttp,got-${delivery.reason.code}` };
    }
    if (Number(delivery.reason.params?.status) !== 500) {
      return { ok: false, code: `backend-reason-http-status-not-500:${String(delivery.reason.params?.status)}` };
    }
    return { ok: true };
  }
  if (expectKind === 'timeout') {
    if (delivery.reason.code !== 'reasonWebhookRequestFailed') {
      return {
        ok: false,
        code: `backend-reason-code-mismatch:expected-reasonWebhookRequestFailed,got-${delivery.reason.code}`,
      };
    }
    return { ok: true };
  }
  return { ok: true };
}

function interpolateTemplate(tpl, params) {
  if (!isPlainObject(params)) return tpl;
  return tpl.replace(/\{([A-Za-z0-9_]+)\}/g, (_m, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

/**
 * Projects a structured DeliverReason to its exact legal localized main-reason texts (zh and en).
 * Does NOT include collapsed raw detail.
 */
function expectedVisibleReasonTexts(reason) {
  if (!isValidDeliverReason(reason)) return [];
  const templates = LOCALE_REASON_TEMPLATES[reason.code] || LOCALE_REASON_TEMPLATES.reasonUnknown;
  return templates.map((tpl) => interpolateTemplate(tpl, reason.params));
}

function isChannelIdLine(line) {
  return line === 'browser' || line === 'system' || /^(?:webhook|bark):[A-Za-z0-9._-]+$/.test(line);
}

/**
 * Parses either:
 *   1) A structured DOM card object captured directly from .dn-set-historyItem elements
 *      (where .dn-ch-deliveryReason excludes collapsed details.dn-ch-reasonRaw), OR
 *   2) A raw innerText string from .dn-set-historyItem (such as R12 history-refresh-4cases.json autoDom.text[0]).
 *
 * Strictly ignores collapsed detail lines after "来自宿主原文" / "Raw host output" so collapsed
 * raw host output can NEVER substitute for the visible main reason.
 */
function parseHistoryDomCard(rawItem) {
  if (isPlainObject(rawItem) && Array.isArray(rawItem.channels)) {
    const channels = [];
    for (const ch of rawItem.channels) {
      if (!isPlainObject(ch) || typeof ch.channelId !== 'string' || !ch.channelId.trim()) {
        return { ok: false, code: 'dom-card-channel-shape-invalid' };
      }
      const statusText = typeof ch.statusText === 'string' ? ch.statusText.trim() : '';
      const status = ch.status && ['ok', 'failed', 'skipped'].includes(ch.status)
        ? ch.status
        : (STATUS_TEXT_MAP.get(statusText) || null);
      if (!status) {
        return { ok: false, code: `dom-card-channel-status-unrecognized:${ch.channelId}:${statusText || ch.status}` };
      }
      channels.push({
        channelId: ch.channelId.trim(),
        status,
        statusText,
        reasonText: typeof ch.reasonText === 'string' ? ch.reasonText.trim() : '',
      });
    }
    const titleMessage = typeof rawItem.titleMessage === 'string'
      ? rawItem.titleMessage
      : (typeof rawItem.title === 'string' && typeof rawItem.message === 'string'
          ? `${rawItem.title}：${rawItem.message}`
          : '');
    return {
      ok: true,
      kindText: typeof rawItem.kindText === 'string' ? rawItem.kindText.trim() : '',
      timeText: typeof rawItem.timeText === 'string' ? rawItem.timeText.trim() : '',
      suppressed: Boolean(rawItem.suppressed),
      titleMessage,
      title: typeof rawItem.title === 'string' ? rawItem.title : null,
      message: typeof rawItem.message === 'string' ? rawItem.message : null,
      channels,
      rawText: typeof rawItem.rawText === 'string' ? rawItem.rawText : '',
    };
  }

  if (typeof rawItem !== 'string' || !rawItem.trim()) {
    return { ok: false, code: 'dom-card-empty' };
  }
  const lines = rawItem.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (lines.length < 3) {
    return { ok: false, code: 'dom-card-too-short' };
  }
  const kindText = lines[0];
  let idx = 1;
  let timeText = '';
  if (/^\d{2}:\d{2}:\d{2}$/.test(lines[idx])) {
    timeText = lines[idx];
    idx += 1;
  }
  let suppressed = false;
  if (idx < lines.length && SUPPRESSED_LABELS.has(lines[idx])) {
    suppressed = true;
    idx += 1;
  }
  if (idx >= lines.length) {
    return { ok: false, code: 'dom-card-missing-title-message' };
  }
  const titleMessage = lines[idx];
  idx += 1;

  const channels = [];
  let inCollapsedDetail = false;
  while (idx < lines.length) {
    const line = lines[idx];
    if (isChannelIdLine(line) && idx + 1 < lines.length && STATUS_TEXT_MAP.has(lines[idx + 1])) {
      inCollapsedDetail = false;
      const channelId = line;
      const statusText = lines[idx + 1];
      const status = STATUS_TEXT_MAP.get(statusText);
      idx += 2;
      let reasonText = '';
      if (
        idx < lines.length
        && !isChannelIdLine(lines[idx])
        && !DETAIL_TOGGLE_LABELS.has(lines[idx])
      ) {
        reasonText = lines[idx];
        idx += 1;
      }
      channels.push({ channelId, status, statusText, reasonText });
      continue;
    }
    if (DETAIL_TOGGLE_LABELS.has(line)) {
      inCollapsedDetail = true;
      idx += 1;
      continue;
    }
    if (inCollapsedDetail) {
      // Ignore collapsed raw host detail lines (they must NEVER substitute for main reasonText)
      idx += 1;
      continue;
    }
    idx += 1;
  }

  return {
    ok: true,
    kindText,
    timeText,
    suppressed,
    titleMessage,
    title: null,
    message: null,
    channels,
    rawText: rawItem,
  };
}

/**
 * Verifies a single parsed visible DOM card against its corresponding server HistoryEntry.
 * Checks:
 *   - exact title + message match (not unrelated row!)
 *   - suppressed flag match
 *   - every channel visible name, status, and visible main reason (localized zh/en)
 *   - no false success or swapped reason (e.g. HTTP 500 vs timeout)
 */
function verifyDomCardAgainstRecord(rawDomItem, serverRecord, labelPrefix = 'auto:0') {
  const errors = [];
  if (!isPlainObject(serverRecord)) {
    return [`dom-missing-server-record:${labelPrefix}`];
  }
  const parsed = parseHistoryDomCard(rawDomItem);
  if (!parsed.ok) {
    return [`dom-card-parse-failed:${labelPrefix}:${parsed.code}`];
  }

  const expectedTitleMessage = `${serverRecord.title ?? ''}：${serverRecord.message ?? ''}`;
  if (parsed.title !== null && parsed.message !== null) {
    if (parsed.title !== serverRecord.title || parsed.message !== serverRecord.message) {
      errors.push(`dom-card-content-mismatch:${labelPrefix}`);
    }
  } else if (parsed.titleMessage !== expectedTitleMessage) {
    errors.push(`dom-card-content-mismatch:${labelPrefix}`);
  }

  const expectedSuppressed = serverRecord.suppressed === 'quiet';
  if (parsed.suppressed !== expectedSuppressed) {
    errors.push(`dom-card-suppressed-mismatch:${labelPrefix}`);
  }

  const serverChannels = Array.isArray(serverRecord.channels) ? serverRecord.channels : [];
  if (parsed.channels.length !== serverChannels.length) {
    errors.push(`dom-card-channel-count-mismatch:${labelPrefix}:${parsed.channels.length}!=${serverChannels.length}`);
  }

  for (const sc of serverChannels) {
    if (!isPlainObject(sc)) continue;
    const matches = parsed.channels.filter((dc) => dc.channelId === sc.channelId);
    if (matches.length !== 1) {
      errors.push(`dom-channel-missing-or-duplicate:${labelPrefix}:${sc.channelId}`);
      continue;
    }
    const dc = matches[0];
    if (dc.status !== sc.status) {
      errors.push(`dom-channel-status-mismatch:${labelPrefix}:${sc.channelId}:${dc.status}!=${sc.status}`);
    }
    if (sc.status === 'ok') {
      if (dc.reasonText !== '') {
        errors.push(`dom-channel-ok-unexpected-reason:${labelPrefix}:${sc.channelId}`);
      }
    } else if (sc.status === 'failed' || sc.status === 'skipped') {
      if (sc.reason !== undefined) {
        const allowed = expectedVisibleReasonTexts(sc.reason);
        if (allowed.length === 0) {
          errors.push(`dom-backend-reason-unprojectable:${labelPrefix}:${sc.channelId}`);
        } else if (!allowed.includes(dc.reasonText)) {
          errors.push(`frontend-dom-reason-mismatch:${labelPrefix}:${sc.channelId}:got=${dc.reasonText || '<empty>'}`);
        }
      }
    }
  }

  return errors;
}

/**
 * Formats a HistoryEntry into the exact visible DOM text rendered by R14 history.tsx + rows.tsx.
 * Supports locale 'zh' or 'en'. Useful for deterministic synthetic test generation & cross-checking.
 */
function renderHistoryEntryDomText(record, locale = 'zh') {
  const isEn = locale === 'en';
  const kindMap = isEn
    ? { ask: 'Approval pending', question: 'Question for you', done: 'Task completed', 'subagent-done': 'Subtask completed', error: 'Task failed', 'turn-end': 'Turn completed', test: 'Test' }
    : { ask: '审批等待', question: '向你提问', done: '任务完成', 'subagent-done': '子任务完成', error: '任务出错', 'turn-end': '轮次完成', test: '测试' };
  const statusMap = isEn
    ? { ok: 'Delivered', failed: 'Failed', skipped: 'Not sent' }
    : { ok: '已投递', failed: '投递失败', skipped: '未发出' };
  const d = new Date(record.ts || 0);
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const lines = [kindMap[record.kind] || String(record.kind || ''), time];
  if (record.suppressed === 'quiet') {
    lines.push(isEn ? 'Suppressed by do-not-disturb' : '免打扰拦截未发出');
  }
  lines.push(`${record.title ?? ''}：${record.message ?? ''}`);
  for (const ch of record.channels || []) {
    lines.push(ch.channelId);
    lines.push(statusMap[ch.status] || ch.status);
    if (ch.reason && isValidDeliverReason(ch.reason)) {
      const texts = expectedVisibleReasonTexts(ch.reason);
      const chosen = isEn ? texts[1] : texts[0];
      if (chosen) lines.push(chosen);
      if (ch.reason.detail) {
        lines.push(isEn ? 'Raw host output' : '来自宿主原文');
      }
    }
  }
  return lines.join('\n');
}

module.exports = {
  LOCALE_REASON_TEMPLATES,
  isValidDeliverReason,
  canonicalReasonKey,
  validateBackendDeliveryReason,
  expectedVisibleReasonTexts,
  parseHistoryDomCard,
  verifyDomCardAgainstRecord,
  renderHistoryEntryDomText,
};
