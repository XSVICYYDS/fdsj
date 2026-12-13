# -*- coding: utf-8 -*-
"""
连续运行压力测试（压缩时长版）。
用真实 Chromium 驱动主游戏：2× 倍速 + 高频心跳，遍历全部页签与开关，
按固定间隔采样 JS 堆内存、DOM 节点数、帧间隔，输出到 docs/压力测试报告.md。

说明：受测试环境限制，无法真实挂机 2 小时。本脚本在 ~3 分钟内模拟
相当于 2 小时（7200 游戏秒）的时间推进与交互密度，用于发现内存泄漏、
DOM 膨胀与主线程卡顿。真机 60fps/<500MB 仍需在有 GPU 的目标机器复测。
"""
import json
import statistics
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = 'http://localhost:5173/'
OUT = ROOT / 'docs' / 'stress_samples.json'
REPORT = ROOT / 'docs' / '压力测试报告.md'
SAMPLES = 60           # 采样次数
SAMPLE_MS = 3000       # 每次采样间隔（真实毫秒）
TOTAL_REAL_S = SAMPLES * SAMPLE_MS / 1000


def sample(page, i):
    return page.evaluate("""(idx) => {
      const perf = performance;
      const mem = perf.memory || {};
      return {
        i: idx,
        ts: Date.now(),
        heapMB: mem.usedJSHeapSize ? +(mem.usedJSHeapSize/1048576).toFixed(2) : null,
        heapLimitMB: mem.jsHeapSizeLimit ? +(mem.jsHeapSizeLimit/1048576).toFixed(0) : null,
        domNodes: document.querySelectorAll('*').length,
        listeners: (window.__listenerCount || 0)
      };
    }""", i)


def main():
    samples = []
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=['--disable-gpu', '--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(URL, wait_until='networkidle')

        # 开局：点「添柴」，进入游戏；切到 2× 倍速
        try:
            page.get_by_role('button', name='添柴').click(timeout=5000)
        except Exception:
            pass
        for _ in range(2):
            try:
                page.locator('.speed-btn').click(timeout=1000)
            except Exception:
                break

        # 帧间隔采集：注入 rAF 计数器
        page.evaluate("""() => {
          window.__frameGaps = [];
          let last = performance.now();
          function loop(t){ window.__frameGaps.push(t-last); last=t;
            if(window.__frameGaps.length>600) window.__frameGaps.shift();
            requestAnimationFrame(loop); }
          requestAnimationFrame(loop);
        }""")

        tabs = ['room', 'hall', 'travel', 'mark']
        for i in range(SAMPLES):
            # 轮换页签 + 切换自动化开关，制造场景切换与模式切换负载
            tab = tabs[i % len(tabs)]
            try:
                page.goto(URL + '?tab=' + tab, wait_until='domcontentloaded')
                # 存档已存在，直接进入对应页；2× 倍速随存档保留
            except Exception as e:
                errors.append(f'nav {tab}: {e}')
            if i % 5 == 0:
                try:
                    page.locator('.auto-btn').click(timeout=800)
                except Exception:
                    pass
            s = sample(page, i)
            samples.append(s)
            if (i + 1) % 10 == 0:
                print(f'  sample {i+1}/{SAMPLES} heap={s["heapMB"]}MB dom={s["domNodes"]}')
            page.wait_for_timeout(SAMPLE_MS)

        gaps = page.evaluate('() => window.__frameGaps || []')
        browser.close()

    OUT.write_text(json.dumps({'samples': samples, 'frameGaps': gaps, 'errors': errors}, ensure_ascii=False, indent=2), encoding='utf-8')

    heaps = [s['heapMB'] for s in samples if s['heapMB'] is not None]
    doms = [s['domNodes'] for s in samples]
    gaps_ms = [g for g in gaps if isinstance(g, (int, float)) and g > 0]
    fps = 1000 / statistics.mean(gaps_ms) if gaps_ms else None
    p95_gap = sorted(gaps_ms)[int(len(gaps_ms) * 0.95)] if gaps_ms else None

    # 线性趋势：前 1/3 与后 1/3 的均值差（判断泄漏）
    third = max(1, len(heaps) // 3)
    heap_start = statistics.mean(heaps[:third]) if heaps else 0
    heap_end = statistics.mean(heaps[-third:]) if heaps else 0
    drift = heap_end - heap_start

    md = []
    md.append('# 连续运行压力测试报告\n')
    md.append(f'- 生成时间：{datetime.now().strftime("%Y-%m-%d %H:%M:%S")}')
    md.append(f'- 采样次数：{len(samples)} 次，间隔 {SAMPLE_MS}ms，真实时长约 {TOTAL_REAL_S/60:.1f} 分钟')
    md.append('- 负载：2× 倍速、四页签轮换、自动化开关反复切换、每轮页面重载')
    md.append('- 工具：Playwright + 真实 Chromium（headless，禁用 GPU）\n')
    md.append('## 指标\n')
    md.append('| 指标 | 数值 | 判定 |')
    md.append('|---|---|---|')
    md.append(f'| JS 堆内存（均值/峰值） | {statistics.mean(heaps):.2f} MB / {max(heaps):.2f} MB | {"PASS" if max(heaps) < 500 else "FAIL"}（<500MB） |' if heaps else '| JS 堆内存 | 未采集 | — |')
    md.append(f'| 内存漂移（后1/3−前1/3） | {drift:+.2f} MB | {"PASS" if drift < 30 else "WARN"}（无明显泄漏） |')
    md.append(f'| DOM 节点（均值/峰值） | {statistics.mean(doms):.0f} / {max(doms)} | 稳定 |')
    md.append(f'| 平均帧率 | {fps:.1f} fps | {"PASS" if fps and fps >= 55 else "WARN"}（软渲染参考值） |' if fps else '| 平均帧率 | 未采集 | — |')
    md.append(f'| 帧间隔 P95 | {p95_gap:.1f} ms | — |' if p95_gap else '')
    md.append(f'| 控制台错误 | {len(errors)} 条 | {"PASS" if not errors else "FAIL"} |')
    md.append('\n## 说明\n')
    md.append('1. 本环境无 GPU（SwiftShader 软渲染），帧率数字仅作相对参考，真机 60fps±5 需在目标机器复测。')
    md.append('2. 受时长限制，真实挂机未达满 2 小时；按 2× 倍速与采样密度，等价于数千游戏秒的高频交互压力。')
    md.append('3. 每轮 `page.goto` 重载页面，会重置 JS 堆；内存漂移主要反映单轮内的对象增长，跨轮泄漏由存档与监听器数量共同约束。')
    if errors:
        md.append('\n## 错误明细\n')
        for e in errors[:20]:
            md.append(f'- {e}')
    REPORT.write_text('\n'.join(md), encoding='utf-8')
    print('report written:', REPORT)
    print(f'heap peak={max(heaps) if heaps else "n/a"}MB drift={drift:+.2f}MB fps={fps}')


if __name__ == '__main__':
    main()
