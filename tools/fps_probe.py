# -*- coding: utf-8 -*-
"""
帧率探针：在单个页面稳定运行时采集 requestAnimationFrame 帧间隔。
与 stress_test.py 分开，避免页面重载冲掉 rAF 计数器。
输出到 docs/fps_samples.json，供压力测试报告引用。
"""
import json
import statistics
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = 'http://localhost:5173/?tab=travel'
OUT = ROOT / 'docs' / 'fps_samples.json'
DURATION_MS = 15000


def main():
    result = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=['--disable-gpu', '--no-sandbox'])
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        page.goto(URL, wait_until='networkidle')
        # 用 seed 页进入中局（有地图、方向键、倍速按钮等持续渲染元素）
        page.goto('http://localhost:5173/tools/seed-page.html?mode=travel&tab=travel&noraid=1', wait_until='networkidle')

        page.evaluate("""() => {
          window.__gaps = [];
          let last = 0;
          function loop(t){
            if (last) { window.__gaps.push(t - last); if (window.__gaps.length > 2000) window.__gaps.shift(); }
            last = t; requestAnimationFrame(loop);
          }
          requestAnimationFrame(loop);
        }""")
        page.wait_for_timeout(DURATION_MS)
        gaps = page.evaluate('() => window.__gaps')
        browser.close()

    valid = [g for g in gaps if isinstance(g, (int, float)) and 0 < g < 1000]
    if valid:
        mean_gap = statistics.mean(valid)
        fps = 1000 / mean_gap
        srt = sorted(valid)
        p95 = srt[int(len(srt) * 0.95)]
        p5 = srt[int(len(srt) * 0.05)]
        result = {
            'generated': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            'frames': len(valid),
            'durationMs': DURATION_MS,
            'avgFps': round(fps, 1),
            'meanGapMs': round(mean_gap, 2),
            'p5GapMs': round(p5, 2),
            'p95GapMs': round(p95, 2),
            'minFps': round(1000 / p95, 1),
            'maxFps': round(1000 / p5, 1),
            'note': 'headless + 禁用GPU（SwiftShader软渲染），真机数字需复测'
        }
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
