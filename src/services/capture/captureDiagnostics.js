export const CAPTURE_STAGE_LABELS = Object.freeze({
  preparing: '准备资源',
  layout: '整理布局',
  rendering: '渲染画布',
  encoding: '编码 PNG',
  success: '导出完成',
  warning: '导出完成（有缺图）',
  failed: '导出失败'
});

const ERROR_MESSAGES = {
  cancelled: ['已取消导出', '这次导出已停止。', '需要时可重新截图。'],
  'image-all-failed': ['图片全部加载失败', '所需加载的图片均未就绪。', '检查网络，等页面图片显示后再重新截图。'],
  'image-load-timeout': ['图片加载超时', '导出所需图片长时间没有加载完成。', '检查页面图片和网络连接，再重新截图。'],
  'render-timeout': ['画布渲染超时', '浏览器没能在规定时间内完成画布渲染。', '关闭占用资源的页面，或缩小导出范围后重试。'],
  'canvas-allocation': ['画布尺寸超出浏览器能力', '浏览器无法为这张图分配所需的画布。', '缩小导出范围，或换到内存更充足的设备重试。'],
  'tainted-canvas': ['浏览器阻止了 PNG 编码', '画布使用了未经跨域许可的图像资源。', '重新加载页面并重试，若仍失败可复制诊断信息。'],
  'network-fetch': ['资源请求失败', '导出时有资源请求未能完成。', '检查网络连接，等资源加载后再重试。'],
  'to-blob-failed': ['无法编码 PNG', '浏览器没有生成可下载的 PNG 文件。', '缩小导出范围或关闭其他页面后重试。'],
  'engine-load-failed': ['截图组件加载失败', '浏览器未能加载截图所需的代码。', '刷新页面以获取最新代码，然后重新截图。'],
  'previous-render-busy': ['上一张截图仍在渲染', '浏览器还在处理上一次的画布任务。', '等上一张结束后重新截图。'],
  'svg-foreign-object-event': ['浏览器无法渲染 SVG 截图', '浏览器拒绝了包含页面内容的 SVG 图像。', '缩小导出范围或使用其他浏览器重试。'],
  unknown: ['截图失败', '导出遇到了未识别的错误。', '重新截图，若仍失败可复制诊断信息。']
};

const getPublicPathname = source => {
  if (typeof source !== 'string' || !source.trim() || /^[a-z]:[\\/]/i.test(source) || source.includes('\\')) return '';
  try {
    const url = new URL(source, 'https://capture.invalid/');
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const path = decodeURIComponent(url.pathname);
    if (/[\\?#\r\n]/.test(path) || /^\/(?:[a-z]:\/|users\/|home\/|private\/|volumes\/)/i.test(path)) return '';
    if (/(?:@|\/(?:token|auth|session|api[-_]?key|signatures?)\/)/i.test(path)) return '';
    return url.pathname.slice(0, 200);
  } catch {
    return '';
  }
};

const redact = value => String(value ?? '')
  .replace(/\b(?:data|blob|file):[^\s<>"']+/gi, '[本地资源]')
  .replace(/(?:\bhttps?:)?\/\/[^\s<>"']+/gi, url => getPublicPathname(url) || '[资源地址]')
  .replace(/(?:[a-z]:[\\/]|\/(?:Users|home|private|Volumes)\/)[^\r\n<>"';,]+/gi, '[本地路径]')
  .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[邮箱]')
  .replace(/[?#][^\s<>"']+/g, '')
  .replace(/\b(?:bearer\s+|(?:access[-_]?token|api[-_]?key|password|token|signature|authorization|session)\s*[:=]\s*)[^\s,;]+/gi, '[凭证]')
  .replace(/[\u0000-\u001f\u007f]+/g, ' ')
  .trim()
  .slice(0, 320);

export function classifyCaptureError(error, { stage = 'preparing' } = {}) {
  const name = error?.name || (error?.type && error?.constructor?.name) || '';
  const message = error?.message ?? (error == null ? '' : String(error));
  const signal = String(message);
  let code = Object.hasOwn(ERROR_MESSAGES, error?.code) ? error.code : 'unknown';
  if (code === 'unknown') {
    if (name === 'AbortError' || /export-cancelled/i.test(signal)) code = 'cancelled';
    else if (/previous-render-(?:busy|still-running)/i.test(signal)) code = 'previous-render-busy';
    else if (/(?:image.*(?:timeout|timed out)|图片.*超时)/i.test(signal)) code = 'image-load-timeout';
    else if (/(?:render|capture)[- ]timeout|渲染.*超时/i.test(signal)) code = 'render-timeout';
    else if (name === 'SecurityError' || /tainted|cross-origin.*canvas/i.test(signal)) code = 'tainted-canvas';
    else if (/canvas.*(?:allocat|too large|size|dimensions?|area|memory|context.*unavailable|limit)|分配.*画布|画布.*(?:内存|超出|尺寸受限)|out of memory/i.test(signal)) code = 'canvas-allocation';
    else if (/dynamic(?:ally)? import|loading chunk|chunkloaderror|importing a module script|module script.*fail/i.test(name + ' ' + signal)) code = 'engine-load-failed';
    else if (/toblob|png encod/i.test(signal)) code = 'to-blob-failed';
    else if (/failed to fetch|networkerror|network request|load failed|net::err_|fetch failed/i.test(name + ' ' + signal)) code = 'network-fetch';
    else if (/^\[object \w*Event\]$|^Event$/.test(signal) || /(?:^|\w)Event$/.test(name)) code = 'svg-foreign-object-event';
  }
  const [title, reason, suggestion] = ERROR_MESSAGES[code];
  return {
    code, title, reason, suggestion,
    stageLabel: CAPTURE_STAGE_LABELS[stage] || CAPTURE_STAGE_LABELS.preparing,
    rawMessage: [redact(name), redact(signal)].filter(Boolean).join(': ') || '无错误消息'
  };
}

const formatPair = ({ current, total }) => current + ' / ' + total;
const formatRatio = ratio => 'x' + Number(ratio).toFixed(2);
const formatDimensions = ({ width, height, canvasWidth, canvasHeight }) =>
  width + '×' + height + (canvasWidth && canvasHeight ? ' → ' + canvasWidth + '×' + canvasHeight : '') + ' px';
const formatImages = ({ total, ready, failed, pending }) =>
  ready + ' / ' + total + (failed ? '（失败 ' + failed + '）' : '') + (pending ? '，待处理 ' + pending : '');
const formatElapsed = ms => ms < 1000 ? Math.round(ms) + 'ms' : (ms / 1000).toFixed(1) + 's';
const formatBytes = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB'
  : bytes >= 1024 ? (bytes / 1024).toFixed(1) + ' KB' : bytes + ' B';

export function formatCaptureMetrics(metrics = {}) {
  const { target, images, dimensions, pixelRatio, engine, section, page, attempt, elapsedMs, fileSizeBytes } = metrics;
  return [
    ['目标', target],
    ['图片就绪', images && formatImages(images)],
    ['画布', dimensions && formatDimensions(dimensions)],
    ['像素比', pixelRatio > 0 && formatRatio(pixelRatio)],
    ['引擎', engine],
    ['区块', section && formatPair(section)],
    ['页数', page && formatPair(page)],
    ['尝试', attempt && formatPair(attempt)],
    ['耗时', Number.isFinite(elapsedMs) && formatElapsed(elapsedMs)],
    ['PNG 体积', Number.isFinite(fileSizeBytes) && formatBytes(fileSizeBytes)]
  ].filter(([, value]) => Boolean(value));
}

const browserFamily = agent => /(?:Chrome|Chromium|Edg|CriOS)\/[\d.]+/.test(agent) && !/(?:iPhone|iPad|iPod)/.test(agent)
  ? 'Chromium' : /AppleWebKit/.test(agent) ? 'WebKit' : /Firefox|Gecko\//.test(agent) ? 'Gecko' : '未知';

const makeReport = (entry, details, failedPaths, attempts) => {
  const { metrics, stageLabel, errorInfo, warnings } = details;
  const { innerWidth, innerHeight, devicePixelRatio, navigator } = globalThis;
  return [
    'PNG 导出诊断',
    '入口: ' + redact(entry),
    '阶段: ' + (errorInfo?.stageLabel || stageLabel),
    ...formatCaptureMetrics(metrics).map(([label, value]) => label + ': ' + (label === '目标' ? redact(value) : value)),
    ...(errorInfo ? ['错误码: ' + errorInfo.code, '原始错误: ' + errorInfo.rawMessage] : []),
    ...warnings,
    ...(failedPaths.length ? ['失败图片路径（最多 20 条）', ...failedPaths] : []),
    ...(attempts.length ? ['尝试轨迹', ...attempts.map(({ current, pixelRatio, fallbackScale, engines, result, page }) =>
      (page ? '第 ' + page + ' 页 · ' : '') + current + ' · ' + formatRatio(pixelRatio)
      + (fallbackScale && fallbackScale !== pixelRatio ? ' → ' + formatRatio(fallbackScale) : '')
      + ' · ' + engines.join(' → ') + ' · ' + result
    )] : []),
    ...(innerWidth > 0 && innerHeight > 0 ? ['视口: ' + innerWidth + '×' + innerHeight + ' · DPR ' + (devicePixelRatio || 1)] : []),
    '内核: ' + browserFamily(navigator?.userAgent || '')
  ].join('\n');
};

export function createCaptureDiagnostics({ entry, target, onUpdate, startedAt = Date.now() } = {}) {
  const attempts = [];
  let failedPaths = [];
  let details = {
    stage: 'preparing', stageLabel: CAPTURE_STAGE_LABELS.preparing,
    progress: { percent: null, label: CAPTURE_STAGE_LABELS.preparing },
    metrics: { target, elapsedMs: 0 }, warnings: [], errorInfo: null, diagnosticText: '', startedAt
  };

  const update = (patch = {}) => {
    const stage = patch.stage || details.stage;
    const stageLabel = CAPTURE_STAGE_LABELS[stage];
    const progress = patch.progress || (stage === details.stage ? details.progress : { percent: null, label: stageLabel });
    const { percent } = progress;
    details = {
      ...details, ...patch, stage, stageLabel,
      progress: { percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null, label: progress.label || stageLabel },
      metrics: { ...details.metrics, ...patch.metrics, elapsedMs: Math.max(0, Date.now() - startedAt) }
    };
    if (stage === 'warning' || stage === 'failed') details.diagnosticText = makeReport(entry, details, failedPaths, attempts);
    onUpdate?.(details);
    return details;
  };

  const onImageProgress = ({ total, ready, failed, pending = Math.max(0, total - ready - failed), failedSources }) => {
    if (failedSources) failedPaths = [...new Set(failedSources.map(getPublicPathname).filter(Boolean))].slice(0, 20);
    const metrics = { images: { total, ready, failed, pending } };
    const progress = details.stage === 'preparing'
      ? { percent: total ? Math.round((ready + failed) * 100 / total) : null, label: '已处理 ' + (ready + failed) + ' / ' + total + ' 张' }
      : details.progress;
    return update({ metrics, progress });
  };

  const startAttempt = ({ current, total, width, height, canvasWidth, canvasHeight, pixelRatio, engine }) => {
    const previous = attempts.at(-1);
    if (previous?.result === '进行中') previous.result = '成功';
    attempts.push({ current, pixelRatio, engines: [engine], result: '进行中', page: details.metrics.page?.current });
    return update({
      stage: 'rendering', progress: { percent: null, label: '渲染画布' },
      metrics: { attempt: { current, total }, dimensions: { width, height, canvasWidth, canvasHeight }, pixelRatio, engine, section: null }
    });
  };

  const onSectionProgress = ({ index, total }) => update({
    progress: { percent: Math.round((index - 1) * 100 / total), label: '正在渲染第 ' + index + ' / ' + total + ' 区块' },
    metrics: { section: { current: index, total }, engine: attempts.at(-1)?.engines[0] || details.metrics.engine }
  });

  const onEngineFallback = ({ from, to, scale }) => {
    if (details.stage !== 'rendering') return details;
    const attempt = attempts.at(-1);
    if (attempt && attempt.engines.at(-1) !== to) attempt.engines.push(to);
    const { section, dimensions } = details.metrics;
    const metrics = { engine: from === 'html-to-image' ? to + '（SVG 降级）' : to };
    if (!section && dimensions && scale > 0) {
      if (attempt) attempt.fallbackScale = scale;
      Object.assign(metrics, {
        pixelRatio: scale,
        dimensions: { ...dimensions, canvasWidth: Math.floor(dimensions.width * scale), canvasHeight: Math.floor(dimensions.height * scale) }
      });
    }
    return update({ metrics });
  };

  const attemptFailed = error => {
    const attempt = attempts.at(-1);
    if (!attempt) return;
    const info = classifyCaptureError(error, details);
    attempt.result = info.code + ' (' + info.rawMessage + ')';
  };

  const finish = ({ fileSizeBytes } = {}) => {
    const attempt = attempts.at(-1);
    if (attempt?.result === '进行中') attempt.result = '成功';
    const failed = details.metrics.images?.failed || 0;
    const stage = failed ? 'warning' : 'success';
    return update({
      stage,
      warnings: failed ? ['导出已完成，但有 ' + failed + ' 张图片未加载，已使用占位图。'] : [],
      progress: { percent: 100, label: CAPTURE_STAGE_LABELS[stage] },
      metrics: { fileSizeBytes }
    });
  };

  const fail = error => {
    if (error?.imageResult) onImageProgress(error.imageResult);
    if (attempts.at(-1)?.result === '进行中') attemptFailed(error);
    return update({ stage: 'failed', errorInfo: classifyCaptureError(error, details) });
  };

  return { get details() { return details; }, update, onImageProgress, startAttempt, onSectionProgress, onEngineFallback, attemptFailed, finish, fail };
}
