# -*- coding: utf-8 -*-
"""
把 style.css 中「核心 UI」与「事件模态」段的硬编码黑白灰替换为主题变量，
使 body.night 能真正反转配色。

刻意跳过：
  564-701  彩色主题 + 变量定义段（这里是变量的源头，不能被替换）
  702-1749 过场动画段（全屏覆盖层，按设计固定黑白，不随昼夜变化）
"""
import re
import sys

PATH = r'E:\01_开发项目\fdsj\src\style.css'
SKIP_FROM, SKIP_TO = 564, 1749

PAPERY = {'#fff', '#ffffff', '#fafafa', '#fbfbfb'}
INKY = {'#111', '#000', '#1a1a1a'}
SOFT = {'#ddd', '#ccc', '#e5e5e5'}
HOVER = {'#eee', '#f2f2f2', '#f5f5f5'}
MUTED = {'#666', '#555', '#444'}
MUTED2 = {'#888', '#777', '#999'}   # #999 用于进度条填充，夜间仍需可见，归入 muted-2
FAINT = {'#aaa', '#bbb'}


def prop_of(line, pos):
    """取该位置所属的 CSS 属性名"""
    seg = line[:pos]
    found = re.findall(r'([-a-zA-Z]+)\s*:\s*[^;:]*$', seg)
    return found[-1] if found else ''


def map_color(prop, color):
    c = color.lower()
    is_edge = ('border' in prop or 'outline' in prop or 'box-shadow' in prop)
    if c in PAPERY:
        return 'var(--line)' if is_edge else 'var(--paper)'
    if c in INKY:
        return 'var(--line)' if is_edge else 'var(--ink)'
    if c in SOFT:
        return 'var(--soft-line)'
    if c in HOVER:
        return 'var(--hover)'
    if c in MUTED:
        return 'var(--muted)'
    if c in MUTED2:
        return 'var(--muted-2)'
    if c in FAINT:
        return 'var(--faint)'
    return None


def main(apply):
    with open(PATH, encoding='utf-8') as f:
        lines = f.read().split('\n')

    changed = 0
    report = []
    for i, line in enumerate(lines):
        ln = i + 1
        if SKIP_FROM <= ln <= SKIP_TO:
            continue
        if 'var(--' in line and line.count('#') == 0:
            continue

        def sub(m):
            nonlocal changed
            color = '#' + m.group(1).lower()
            prop = prop_of(line, m.start())
            new = map_color(prop, color)
            if new is None:
                return m.group(0)
            changed += 1
            return new

        new_line = re.sub(r'#([0-9a-fA-F]{3,6})\b', sub, line)
        if new_line != line:
            report.append(f'{ln}: {line.strip()}\n   -> {new_line.strip()}')
            lines[i] = new_line

    print('\n'.join(report))
    print(f'\n共替换 {changed} 处')

    if apply:
        with open(PATH, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
        print('已写入')


if __name__ == '__main__':
    main('--apply' in sys.argv)
