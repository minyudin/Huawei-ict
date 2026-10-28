#!/usr/bin/env python3
"""把 frontend/public/brand/myoguard-logo-color.svg 的各部件打上 class，连同 intro.css 一起内联进 template.html，生成单文件 index.html。
只读前端的 logo SVG，不往前端写任何东西。
椎骨 / 贴片自带 transform 属性，CSS 动画的 transform 会覆盖它，所以 class 打在外层包裹 <g> 上。
logo 改了或动画改了，重跑本脚本。"""
import re, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
svg = (ROOT / 'frontend/public/brand/myoguard-logo-color.svg').read_text()
head, body = svg.split('</defs>', 1)
defs = head[head.index('<defs>'):] + '</defs>'
body = body[:body.rindex('</svg>')]
order = iter(['swoosh', 'stroke s1', 'stroke s2', 'stroke s3', 'stroke s4', 'stroke s5', 'stroke s6'])
out, vi, in_patch = [], 0, False
for m in re.finditer(r'<(path|rect|circle|g|/g)\b([^>]*)>', body):
    tag, a = m.group(1), m.group(2)
    if tag == 'path' and 'fill="url(#g-' in a: cls = next(order)
    elif tag == 'path' and 'fill="url(#vert' in a: cls = f'vert v{vi}'; vi += 1
    elif tag == 'path' and 'stroke="url(#waveGrad' in a: cls = 'wave'
    elif tag == 'g' and 'rotate(8.75)' in a: cls = 'patch'
    elif tag == 'circle' and 'opacity' in a: cls = 'dot-ring'
    elif tag == 'circle': cls = 'dot'
    elif tag == 'path' and 'fill="#2f7d89"' in a: cls = 'word myo'
    elif tag == 'path' and 'fill="#2a5d96"' in a: cls = 'word guard'
    elif tag == 'path' and 'fill="#5d8796"' in a: cls = 'tagline'
    else: cls = None
    selfclose = a.rstrip().endswith('/')
    attr = a.rstrip()[:-1] if selfclose else a
    if cls and (cls.startswith('vert') or cls == 'patch'):
        if tag == 'g':
            in_patch = True
            out.append(f'<g class="{cls}"><{tag}{attr}>')
        else:
            out.append(f'<g class="{cls}"><{tag}{attr}/></g>')
        continue
    if tag == '/g' and in_patch:
        in_patch = False
        out.append('</g></g>')
        continue
    if cls: attr += f' class="{cls}"'
    out.append(f'<{tag}{attr}{"/" if selfclose else ""}>')
inner = defs + ''.join(out)
tpl = (HERE / 'template.html').read_text()
css = (HERE / 'intro.css').read_text()
(HERE / 'index.html').write_text(tpl.replace('<!--LOGO-->', inner).replace('<link rel="stylesheet" href="intro.css"/>', '<style>\n' + css + '</style>'))
print('ok', vi, 'vertebrae -> index.html')
