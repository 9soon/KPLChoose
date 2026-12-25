#!/bin/bash
# KPL 板块监控 · 一键启动脚本
# 用法: bash start.sh

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo ""
echo "========================================"
echo "  KPL 板块监控 · 启动中..."
echo "========================================"
echo ""

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "错误: 未检测到 Node.js，请先安装: https://nodejs.org/"
    exit 1
fi

echo "Node.js: $(node --version)"
echo ""

# 启动代理服务器（后台运行）
echo "启动代理服务器 (端口 9527)..."
node server.js &
SERVER_PID=$!

# 等待服务器就绪
sleep 2

# 检查服务器是否启动成功
if curl -s http://localhost:9527/status > /dev/null 2>&1; then
    echo "代理服务器启动成功!"
    echo ""
    echo "使用方法："
    echo "   1. 用浏览器打开 kpl1.7.html 文件"
    echo "   2. 页面会自动检测代理并加载数据"
    echo "   3. 状态栏显示 '代理已连接' 表示正常工作"
    echo ""
    echo "按 Ctrl+C 停止代理服务器"
    echo ""
else
    echo "代理服务器启动失败，请检查端口 9527 是否被占用"
    exit 1
fi

# 等待用户按 Ctrl+C 退出
trap "echo ''; echo '正在停止代理服务器...'; kill $SERVER_PID 2>/dev/null; echo '已停止'; exit 0" INT TERM

# 保持脚本运行
wait $SERVER_PID
