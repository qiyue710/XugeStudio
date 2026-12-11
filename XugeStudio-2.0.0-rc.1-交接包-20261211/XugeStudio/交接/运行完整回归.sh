#!/usr/bin/env bash
# 一键完整回归（Linux 开发环境）。
#   bash 交接/运行完整回归.sh             复制一份到临时目录运行，不改动本目录 evidence/ 里的记录（接手核对环境时用）
#   bash 交接/运行完整回归.sh --in-place  在本目录运行，结果写入 evidence/2.0/（重新冻结之后用）
# 自动处理两件原测试脚本需要手动设置的事：
#   XUGE_CHROME  浏览器路径（未设置时自动查找）
#   XUGE_LEGACY  1.0 旧版工程样本（指向 tests/fixtures/旧版工程_莫尔条纹；不设置时 ui_flow 的旧工程步骤会被“跳过”却仍算通过）
set -uo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"

if [ -z "${XUGE_CHROME:-}" ]; then
  for c in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge microsoft-edge-stable; do
    if command -v "$c" >/dev/null 2>&1; then XUGE_CHROME="$(command -v "$c")"; break; fi
  done
fi
if [ -z "${XUGE_CHROME:-}" ]; then   # 退而求其次：Playwright 自带的 Chromium
  XUGE_CHROME="$(python3 - <<'PY' 2>/dev/null
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    print(p.chromium.executable_path)
PY
)"
fi
if [ -z "${XUGE_CHROME:-}" ] || [ ! -x "$XUGE_CHROME" ]; then
  echo "找不到 Chromium 内核浏览器。请设置环境变量 XUGE_CHROME=浏览器可执行文件路径 后重试。"; exit 2
fi
export XUGE_CHROME

if [ "${1:-}" = "--in-place" ]; then
  RUN="$HERE"
else
  RUN="$(mktemp -d "${TMPDIR:-/tmp}/xuge-regress-XXXXXX")/XugeStudio"; mkdir -p "$RUN"
  (cd "$HERE" && tar --exclude='./data' --exclude='./runtime' --exclude='__pycache__' -cf - .) | (cd "$RUN" && tar -xf -)
fi
export XUGE_LEGACY="$RUN/tests/fixtures/旧版工程_莫尔条纹"
[ -d "$XUGE_LEGACY" ] || { echo "缺少旧版工程样本：$XUGE_LEGACY"; exit 2; }

echo "运行目录：$RUN"
echo "浏览器：$XUGE_CHROME"
case "$RUN" in *[[:space:]]*)
  echo "注意：运行目录含空格。tests/run_all.py 的断网测试命令没有给路径加引号（交接/06 C11），"
  echo "      断网端到端测试照常执行，但 ui-flow-offline.json 会写到被空格截断的路径，下面的检查会报“未更新”。" ;;
esac
cd "$RUN" || exit 2
START_MARK="$(mktemp)"; sleep 1
python3 tests/run_all.py
rc=$?

# 额外检查：旧工程迁移这一步必须真的执行了，而不是“跳过”
python3 - "$RUN/evidence/2.0" "$START_MARK" <<'PY'
import json, os, sys
from pathlib import Path
bad = []
start = os.path.getmtime(sys.argv[2])
for name in ('regression.json', 'ui-flow.json', 'ui-flow-offline.json', 'failure.json', 'disk-full.json'):
    f = Path(sys.argv[1]) / name
    if not f.exists() or f.stat().st_mtime < start:
        bad.append(f'{name} 没有在本次运行中更新（结果不可信，见 交接/06 C11）')
for name in ('ui-flow.json', 'ui-flow-offline.json'):
    f = Path(sys.argv[1]) / name
    if not f.exists():
        bad.append(f'{name} 不存在'); continue
    steps = json.loads(f.read_text(encoding='utf-8')).get('steps', [])
    st = [s for s in steps if '旧工程' in s.get('step', '')]
    if not st:
        bad.append(f'{name} 里没有旧工程步骤')
    elif str(st[0].get('detail', '')).startswith('跳过'):
        bad.append(f'{name}：旧工程步骤被跳过（XUGE_LEGACY 无效）')
    else:
        print(f'{name}：旧工程步骤 = {st[0].get("detail")}')
if bad:
    print('检查未通过：' + '；'.join(bad)); sys.exit(3)
PY
chk=$?
rm -f "$START_MARK"
echo "证据目录：$RUN/evidence/2.0"
if [ $rc -ne 0 ] || [ $chk -ne 0 ]; then echo "结论：未全部通过"; exit 1; fi
echo "结论：全部通过"
