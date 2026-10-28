#!/usr/bin/env python3
"""把 frontend/public/brand/myoguard-logo-color.svg 里的各个部件打上 class，内联进 index.html。
改动画只需改 index.html 里的 CSS/JS；logo 改了就重跑本脚本。"""
import re, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[3]
svg = (ROOT / 'frontend/public/brand/myoguard-logo-color.svg').read_text()
head, body = svg.split('</defs>', 1)
defs = head[head.index('<defs>'):] + '</defs>'
body = body[:body.rindex('</svg>')]
order = iter(['swoosh', 'stroke s1', 'stroke s2', 'stroke s3', 'stroke s4', 'stroke s5', 'stroke s6'])
out = []
vi = 0
depth_patch = [0]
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
    attr = a
    selfclose = attr.rstrip().endswith('/')
    if selfclose: attr = attr.rstrip()[:-1]
    # 椎骨 / 贴片自带 transform 属性，动画的 CSS transform 会把它覆盖掉，所以把 class 放在外层包裹 <g> 上
    if cls and (cls.startswith('vert') or cls == 'patch'):
        wrap_open = '<g class="%s">' % cls
        if tag == 'g':
            depth_patch[0] = 1
            out.append(wrap_open + '<%s%s>' % (tag, attr))
        else:
            out.append(wrap_open + '<%s%s/>' % (tag, attr) + '</g>')
        continue
    if tag == '/g' and depth_patch[0]:
        depth_patch[0] = 0
        out.append('</g></g>')
        continue
    if cls is not None: attr += ' class="%s"' % cls
    out.append('<%s%s%s>' % (tag, attr, '/' if selfclose else ''))
inner = ''.join(out)
tpl = pathlib.Path(__file__).with_name('template.html').read_text()
pathlib.Path(__file__).with_name('index.html').write_text(tpl.replace('<!--DEFS-->', defs).replace('<!--BODY-->', inner))
print('ok', vi, 'vertebrae')
