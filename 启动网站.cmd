@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js。请安装 Node.js 22.13 或更高版本，然后重试。
  echo 下载地址：https://nodejs.org/
  pause
  exit /b 1
)
echo GameScope 全球游戏市场与口碑探索
echo 正在启动本地网站；图表可离线使用，AI 助手需要网络和 .env 中的 DeepSeek Key。
node --env-file-if-exists=.env scripts/serve.mjs --open
pause
