"""采集联调页的本地静态服务（`make dev-page`），带 SPA 回退。

为什么不直接用 `python3 -m http.server`：联调页用 pushState 切出 /pricing、/blog/hello 这类地址来测 SDK 的
SPA 路由采集，在这些地址上刷新（例如改了 DevTools 里的 UA 之后）纯静态服务会 404，看起来像服务挂了。
这里对「找不到文件」的路径一律回退到 index.html，与真实 SPA 的服务器行为一致。只用标准库，不引入依赖。
"""

import argparse
import functools
import http.server
import os


class PlaygroundHandler(http.server.SimpleHTTPRequestHandler):
    """静态文件照常返回；路径对应的文件不存在时改为返回 index.html。"""

    def send_head(self):
        path = self.translate_path(self.path)
        if not os.path.exists(path):
            # 只改要读的文件，不改地址：页面里 location.pathname 仍是 /blog/hello，SDK 采集到的就是它
            self.path = "/index.html"
        return super().send_head()

    def log_message(self, format, *args):
        # 浏览器 DevTools 会探测 /.well-known/appspecific/...，回退后变 200，日志里没必要逐条刷屏
        if "/.well-known/" in self.path:
            return
        super().log_message(format, *args)


class PlaygroundServer:
    """解析参数并启动服务。绑定 localhost：页面来源主机必须是站点白名单里的 localhost。"""

    @staticmethod
    def run():
        parser = argparse.ArgumentParser(description="采集联调页的本地静态服务（带 SPA 回退）")
        parser.add_argument("--port", type=int, default=5394)
        parser.add_argument("--directory", default=os.path.join(os.path.dirname(__file__), "ingest-playground"))
        args = parser.parse_args()
        handler = functools.partial(PlaygroundHandler, directory=args.directory)
        with http.server.ThreadingHTTPServer(("localhost", args.port), handler) as server:
            print(f"联调页：http://localhost:{args.port}/?site=<站点ID>&edge=<开发版边缘地址>（Ctrl-C 停止）", flush=True)
            server.serve_forever()


if __name__ == "__main__":
    PlaygroundServer.run()
