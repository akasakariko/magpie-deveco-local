# DevEco CLI 安装与华为账号登录（前置准备）

本插件**不自己弹浏览器登录**，而是读取本机 DevEco CLI 已经保存的 HUAWEI ID 凭据。
因此在使用插件前，需要先在本机安装 DevEco CLI 并登录一次。本文补齐 README「安装」一节略过的这部分。

## 0. 前置条件

- **中国大陆华为账号**，且已完成**实名认证**（未实名会在登录插件时报 `Complete HUAWEI real-name verification ...`）。
- 已同意 DevEco Code 的产品协议（在华为开发者联盟账号中同意即可）。
- **Node.js 22 或更高**（`@deveco/deveco-cli` 的 `engines` 要求）。用 `node -v` 确认；旧版本会因语法不支持报 `Unexpected token '??='`。
- 登录流程最后会把浏览器重定向回本机的 `127.0.0.1:<端口>`（CLI 在该端口起了一个本地回调服务），所以**完成登录的浏览器必须运行在这台机器上**；把链接发到手机或其他电脑打开，协议页点“允许”后会跳到那台机器的 localhost，本机的 CLI 收不到回调，登录不会完成。

> 插件从 DevEco Code `0.3.1-stable` 的源码推导接口，请安装这个固定版本（见 `index.mjs` 的 `CLIENT_VERSION`）。

## 1. 安装 DevEco Code（内含 devecocli）

```sh
npm install -g "@deveco/deveco-code@0.3.1-stable" --registry=https://registry.npmmirror.com
```

华为推荐的镜像源可以避免官方源下载失败。

### ⚠️ 大坑：`devecocli` 不是全局命令

`@deveco/deveco-code` 只在 npm 全局 bin 里暴露一个 `deveco` 命令；真正负责华为登录的
`devecocli`（来自依赖 `@deveco/deveco-cli`，约 1.3.9）**不会**出现在 PATH 里，它的启动脚本在包的嵌套目录中：

```
<npm 全局目录>/@deveco/deveco-code/node_modules/.bin/devecocli
```

其中 `<npm 全局目录>` 用 `npm root -g` 查看。例如 Windows 上通常是
`C:\Users\<你>\AppData\Roaming\npm`，macOS/Linux 通常是 `/usr/local/lib/node_modules` 或 `~/.npm-global/lib/node_modules`。

直接调用这个路径即可，无需改 PATH：

```sh
# Windows（PowerShell）
& "$(npm root -g)\@deveco\deveco-code\node_modules\.bin\devecocli.cmd" --version

# macOS / Linux
"$(npm root -g)/@deveco/deveco-code/node_modules/.bin/devecocli" --version
```

应显示 `1.3.9` 左右。如果想省事，可以把它加进 PATH 或建一个别名：

```sh
# macOS / Linux：写入 ~/.zshrc 或 ~/.bashrc
alias devecocli="$(npm root -g)/@deveco/deveco-code/node_modules/.bin/devecocli"

# Windows PowerShell：写入 $PROFILE
Set-Alias devecocli "$(npm root -g)\@deveco\deveco-code\node_modules\.bin\devecocli.cmd"
```

> 注意别和 `deveco` 混淆：`deveco auth login` 是 OpenCode 分支里添加第三方模型 API key 的，不是华为登录。华为登录一定要用 **`devecocli auth login`**。

## 2. 用华为账号登录

下面的 `devecocli` 指上一步解析出的启动脚本（已加 PATH/别名的话可直接写命令名）。

```sh
devecocli auth login
```

非交互终端（ agent ）可加 `--no-prompt`，跳过「按回车打开浏览器」的确认。

它会打开浏览器到 `https://cn.devecostudio.huawei.com/console/DevEcoIDE/apply`，按提示登录：

- 可以用**短信验证码登录**，也可以用账号密码；
- 如果该浏览器**尚未被信任**，短信验证通过后可能还会要求输入一次账号密码并询问“是否信任此浏览器”，按提示完成即可（信任后下次不用再验证）；
- 最后出现 OAuth 授权页“DevEco CLI 想要访问您的华为帐号”，点**允许**。

看到“您已成功登录 DevEco CLI 客户端”即完成。验证：

```sh
devecocli auth status
# Current user: 150*******
```

## 3. 把凭据对齐给插件（最容易漏的一步）

CLI 把凭据写在 `~/.config/deveco-cli/`，而按 `index.mjs` 的 `localFolders()` / `readLocalJwt()`，插件读取的是：

- `~/.config/deveco/token.enc`
- `~/.config/deveco/token.dek`
- `~/.config/deveco/keys/kek-v*.bin`（或 `~/.local/share/deveco/keys/`）

两者路径不一致，**必须复制一次**。

**Windows（PowerShell）：**

```powershell
$src = "$env:USERPROFILE\.config\deveco-cli"
$dst = "$env:USERPROFILE\.config\deveco"
New-Item -ItemType Directory -Force -Path "$dst\keys" | Out-Null
Copy-Item "$src\token.enc" "$dst\token.enc" -Force
Copy-Item "$src\token.dek" "$dst\token.dek" -Force
Copy-Item "$env:USERPROFILE\.local\share\deveco-cli\keys\kek-v*.bin" "$dst\keys\" -Force
Get-ChildItem "$dst\token.enc", "$dst\token.dek", "$dst\keys\kek-v*.bin" | Select-Object Name, Length
```

**macOS / Linux（sh）：**

```sh
mkdir -p ~/.config/deveco/keys
cp ~/.config/deveco-cli/token.enc ~/.config/deveco/token.enc
cp ~/.config/deveco-cli/token.dek ~/.config/deveco/token.dek
cp ~/.local/share/deveco-cli/keys/kek-v*.bin ~/.config/deveco/keys/
ls -l ~/.config/deveco/token.enc ~/.config/deveco/token.dek ~/.config/deveco/keys/kek-v*.bin
```

> 如果 `~/.config/deveco/keys/` 下已有旧 KEK 文件，上面的命令会用新密钥覆盖它们——这是对的：`token.enc` 是用新密钥加密的（保险起见可先备份旧文件）。

只要重新跑过 `devecocli auth login`（JWT 变了），就要**重新执行一次复制**，然后回到 README 执行：

```sh
magpie plugin login deveco "Use DevEco CLI's sign-in on this computer"
```

日常使用 magpie 会自动刷新 access token，不用管。

## 4. 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| `devecocli` 提示不是命令 | 它不是全局命令，按第 1 节用 `npm root -g` 拼出嵌套路径调用，或加 PATH/别名 |
| `deveco auth login` 让选智谱/DeepSeek 加 API key | 跑错命令了，那是 OpenCode 分支的第三方模型配置；用 `devecocli auth login` |
| 插件报 `Complete HUAWEI real-name verification ...` | 华为账号未实名，或实名后没重新登录；完成实名后 `devecocli auth logout` → `auth login`，再同步凭据 |
| `devecocli` 报 `Unexpected token '??='` | Node 太旧，确认 `node -v` 为 22+，`where node` / `which node` 看 PATH 顺序 |
| 插件显示 0 models / not signed in | 多半是没做第 3 步的凭据复制；复制后重新执行 `magpie plugin login deveco` |
| 浏览器打开登录链接后一直不完成 | 登录回调是本机 `127.0.0.1:<端口>`，必须在运行 CLI 的这台机器上用浏览器完成 |
