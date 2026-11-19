#!/usr/bin/env python3
"""导引页解说视频的本地服务器：/video/* 走 brand/video 静态文件，其余路径转发到前端 (默认 :3000)。

视频页和导引页同源，iframe 才能被视频页控制滚动、读取元素位置。前端代码不改。
用法: python3 serve.py [端口=8766] [前端=http://127.0.0.1:3000]
然后打开 http://localhost:8766/video/guide/index.html
"""
import http.server, json, os, re, sys, urllib.request, urllib.error

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
UPSTREAM = sys.argv[2] if len(sys.argv) > 2 else 'http://127.0.0.1:3000'
# 逐帧导出时真实时间比视频时间慢, 用 SIM_TIME_SCALE 覆盖仿真倍速, 让画面里的仿真进度仍接近 20 倍速
SIM_TS = os.environ.get('SIM_TIME_SCALE')
VIDEO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOP = {'connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'upgrade'}


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=VIDEO_DIR, **k)

    def translate_path(self, path):
        return super().translate_path(path[len('/video'):] or '/')

    def end_headers(self):
        if self.path.startswith('/video/'):
            self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def do_GET(self):
        if self.path.startswith('/video/'):
            return super().do_GET()
        self.proxy()

    def do_HEAD(self):
        if self.path.startswith('/video/'):
            return super().do_HEAD()
        self.proxy()

    do_POST = do_PUT = do_PATCH = do_DELETE = lambda self: self.proxy()

    def proxy(self):
        n = int(self.headers.get('Content-Length') or 0)
        data = self.rfile.read(n) if n else None
        if SIM_TS and data and self.command == 'POST' and re.search(r'/sessions/[^/]+/simulation$', self.path.split('?')[0]):
            b = json.loads(data); b['timeScale'] = float(SIM_TS); data = json.dumps(b).encode()
        req = urllib.request.Request(UPSTREAM + self.path, method=self.command, data=data,
                                     headers={k: v for k, v in self.headers.items() if k.lower() not in HOP | {'host', 'accept-encoding'}})
        try:
            r = urllib.request.urlopen(req, timeout=30)
        except urllib.error.HTTPError as e:
            r = e
        except Exception as e:
            self.send_error(502, str(e)); return
        body = r.read()
        self.send_response(r.status if hasattr(r, 'status') else r.code)
        for k, v in r.headers.items():
            if k.lower() not in HOP:
                self.send_header(k, v)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    print(f'http://localhost:{PORT}/video/guide/index.html  (upstream {UPSTREAM})')
    http.server.ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
