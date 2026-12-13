# -*- coding: utf-8 -*-
"""
方的世界 · 网站图标生成器
风格约束：白底黑字、1px 方框、无圆角（与《小黑屋》极简界面一致）

用法：
  python tools/make_icon.py            # 生成候选三联图（比对用）
  python tools/make_icon.py --build    # 输出正式图标到 public/
"""
import os
import sys
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')

INK = (17, 17, 17, 255)      # --ink #111
PAPER = (255, 255, 255, 255)  # --paper #fff

GRID = 32          # 逻辑网格
SS = 8             # 超采样倍数


def canvas(size=GRID):
    """返回 (image, draw, scale)，坐标为逻辑网格单位"""
    px = size * SS
    img = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img), SS


def rect(d, x, y, w, h, color):
    s = SS
    d.rectangle([x * s, y * s, (x + w) * s - 1, (y + h) * s - 1], fill=color)


# ---------------- 定稿：方框套方（"方的世界"最直白的抽象） ----------------
# 几何（32 网格）：外框 1.5→30.5（线宽 2.7），内白 4.2→27.8，中心方 12.4 居中
def draw_a(d):
    rect(d, 0, 0, 32, 32, PAPER)
    rect(d, 1.5, 1.5, 29, 29, INK)          # 外框
    rect(d, 4.2, 4.2, 23.6, 23.6, PAPER)    # 内白
    rect(d, 9.8, 9.8, 12.4, 12.4, INK)      # 中心方


# ---------------- 候选 B：方框 + 中心方 + 左上角点（"方"字意象） ----------------
def draw_b(d):
    rect(d, 0, 0, 32, 32, PAPER)
    rect(d, 1.5, 1.5, 29, 29, INK)
    rect(d, 4.2, 4.2, 23.6, 23.6, PAPER)
    rect(d, 10.5, 12.5, 11, 11, INK)        # 中心方略下移
    rect(d, 8.2, 6.4, 3.4, 3.4, INK)        # 左上点


# ---------------- 候选 C：方框 + 四象限（右下填实，像世界地图/像素包） ----------------
def draw_c(d):
    rect(d, 0, 0, 32, 32, PAPER)
    rect(d, 1.5, 1.5, 29, 29, INK)
    rect(d, 4.2, 4.2, 23.6, 23.6, PAPER)
    u = 7.6                                  # 小方边长
    g = 2.4                                  # 间距
    x0 = (32 - (u * 2 + g)) / 2
    y0 = x0
    for i in range(2):
        for j in range(2):
            x = x0 + i * (u + g)
            y = y0 + j * (u + g)
            if i == 1 and j == 1:
                rect(d, x, y, u, u, INK)     # 右下实心
            else:
                rect(d, x, y, u, u, INK)     # 其余实心（保持一致）
                rect(d, x + 1.9, y + 1.9, u - 3.8, u - 3.8, PAPER)


# ---------------- 候选 D：方框 + 中心方 + 底部基线（"世界"地面） ----------------
def draw_d(d):
    rect(d, 0, 0, 32, 32, PAPER)
    rect(d, 1.5, 1.5, 29, 29, INK)
    rect(d, 4.2, 4.2, 23.6, 23.6, PAPER)
    rect(d, 11, 9, 10, 10, INK)             # 中心方偏上
    rect(d, 9, 22, 14, 2.2, INK)            # 基线


CANDIDATES = [
    ('A 同心方', draw_a),
    ('B 方字意象', draw_b),
    ('C 四象限', draw_c),
    ('D 方与地面', draw_d),
]


def render(draw_fn, size):
    img, d, _ = canvas()
    draw_fn(d)
    return img.resize((size, size), Image.LANCZOS)


def render_pixel(size):
    """
    小尺寸专用：整数像素网格直接绘制，避免缩放抗锯齿把 1px 边框糊成灰边。
    比例沿用矢量版（边框 2.7/32、中心方约 0.42 倍内空），并强制奇偶对齐，
    保证左右/上下留白严格相等——否则 16px 下会出现 1px 的视觉偏心。
    """
    img = Image.new('RGBA', (size, size), PAPER)
    d = ImageDraw.Draw(img)
    t = max(1, round(size * 2.7 / 32))          # 边框厚度
    inner = size - 2 * t                        # 内空边长
    c = round(inner * 0.42)                     # 中心方边长
    if (c % 2) != (inner % 2):                  # 与内空同奇偶 → 留白对称
        c += 1
    s0 = t + (inner - c) // 2                   # 中心方起点

    d.rectangle([0, 0, size - 1, size - 1], fill=INK)
    d.rectangle([t, t, size - 1 - t, size - 1 - t], fill=PAPER)
    d.rectangle([s0, s0, s0 + c - 1, s0 + c - 1], fill=INK)
    return img


def write_ico(path, images):
    """手写 ICO 容器：每个尺寸独立成帧，内嵌 PNG（Vista+ 支持）"""
    import struct
    import io

    frames = []
    for size, im in images:
        buf = io.BytesIO()
        im.save(buf, format='PNG', optimize=True)
        frames.append((size, buf.getvalue()))

    header = struct.pack('<HHH', 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    entries, blobs = b'', b''
    for size, data in frames:
        dim = 0 if size >= 256 else size
        entries += struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32,
                               len(data), offset)
        blobs += data
        offset += len(data)
    with open(path, 'wb') as f:
        f.write(header + entries + blobs)



def make_sheet(path, cell=128, pad=16):
    n = len(CANDIDATES)
    w = n * (cell + pad) + pad
    h = cell + pad * 2
    sheet = Image.new('RGBA', (w, h), (235, 235, 235, 255))
    for i, (_, fn) in enumerate(CANDIDATES):
        big = render(fn, cell)
        sheet.alpha_composite(big, (pad + i * (cell + pad), pad))
    sheet.save(path)
    print('候选三联图 ->', path)


def build():
    os.makedirs(PUB, exist_ok=True)
    fn = draw_a  # 定稿方案

    # 大尺寸：超采样 + LANCZOS，边缘平滑
    render(fn, 512).save(os.path.join(PUB, 'icon-512.png'), optimize=True)
    render(fn, 192).save(os.path.join(PUB, 'icon-192.png'), optimize=True)
    render(fn, 180).save(os.path.join(PUB, 'apple-touch-icon.png'), optimize=True)
    # 32px 图标本身就要锐利，与 ICO 内的 32 帧保持同一绘制路径
    render_pixel(32).save(os.path.join(PUB, 'favicon-32.png'), optimize=True)

    # 小尺寸：整数网格绘制，边框锐利不糊
    write_ico(os.path.join(PUB, 'favicon.ico'), [
        (16, render_pixel(16)),
        (32, render_pixel(32)),
        (48, render_pixel(48)),
    ])
    print('图标已输出到 public/')


if __name__ == '__main__':
    if '--build' in sys.argv:
        build()
    else:
        make_sheet(os.path.join(ROOT, 'tools', 'icon_candidates.png'))
