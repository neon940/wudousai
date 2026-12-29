# 《吴斗赛》跨网手机联机 · 一键免费云部署指南

本项目已内置单端口生产服务端 `server.mjs`（同时托管网页前端 + `/ws` 实时 WebSocket 房间 + 25s 云代理防断连心跳 + `/healthz` 健康检查），部署后即可获得永久 `https://` 公网链接，任意网络（4G/5G/异地 Wi-Fi）手机直接开战！

---

## 第一步：把本项目推到你的 GitHub 仓库

1. 登录 [GitHub](https://github.com/new) 新建一个空仓库（例如 `wudousai`）；
2. 在项目目录 `d:\Antigravity\EDA\game` 打开 PowerShell 执行：

```powershell
git init
git branch -M main
git add .
git commit -m "吴斗赛：完整猫猫决斗与跨网联机版"
git remote add origin https://github.com/<你的用户名>/wudousai.git
git push -u origin main
```

---

## 第二步：二选一免费上线（推荐 Zeabur，国内手机访问更快）

### 方式 A：Zeabur（支持亚洲节点，微信/手机浏览器流畅）
1. 打开 [https://zeabur.com](https://zeabur.com) 用 GitHub 登录；
2. 点击 **Create Project** → 选择 **香港 / 新加坡 / 东京** 区域 → **Add Service** → **Git** → 选中你的 `wudousai` 仓库；
3. Zeabur 会自动识别 `Dockerfile` 或 `package.json` 完成构建并启动 `server.mjs`；
4. 在服务页面点击 **Networking → Generate Domain**，绑定一个免费的 `xxx.zeabur.app` 域名；
5. 把 `https://xxx.zeabur.app` 发给异地好友，两人用手机浏览器打开即可跨网联机！

### 方式 B：Render（纯免费，自动读取 `render.yaml`）
1. 打开 [https://dashboard.render.com](https://dashboard.render.com) 用 GitHub 登录；
2. 点击 **New + → Blueprint**（或 **Web Service**）→ 选择 `wudousai` 仓库；
3. 平台会自动读取 `render.yaml`（`npm ci && npm run build` + `npm start`）；
4. 等待 1~2 分钟部署完成，即可拿到永久链接 `https://wudousai-cat-duel.onrender.com`！

---

## 第三步：不同网手机联机玩法
1. 你和好友**都用手机浏览器打开公网链接**（如果在微信里点开被提示安全拦截，点右上角 `...` → **「在默认浏览器中打开」**）；
2. 游戏已自带**全屏强制横屏 + 火影手游触控键位**，横握手机直接选猫/配通灵；
3. 一方点 **「🌐 好友联机 → 🏠 创建房间」**，把 4 位房号或带 `?room=xxxx` 的邀请链接发给好友；
4. 好友输入 4 位房号进入并点 **「✋ 准备就绪」**，房主点 **「⚔ 联机开战」** 即可实时跨网 PK！
