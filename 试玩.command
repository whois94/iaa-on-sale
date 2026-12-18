#!/bin/zsh
# Starts the last local build. No package installation or network access is required.
cd "${0:A:h}" || exit 1
if [[ ! -f dist/index.html ]]; then
  echo "首次试玩请在项目目录执行 npm ci 和 npm run build，再打开此启动器。"
  exit 1
fi
if ! command -v python3 >/dev/null; then
  echo "找不到 Python 3。也可以在项目目录执行 npm run preview 预览构建结果。"
  exit 1
fi
exec python3 -u - "$@" <<'PYTHON'
import functools
import http.server
import sys
import webbrowser

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
try:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 4173), handler)
except OSError:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)

with server:
    url = "http://127.0.0.1:%d/" % server.server_port
    print("《开店之前》已启动，试玩地址为 " + url)
    print("游戏期间请保留此窗口。按 Control+C 可停止。")
    if "--no-open" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
PYTHON
