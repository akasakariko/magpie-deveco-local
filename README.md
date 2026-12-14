# magpie-deveco-local

把本机 **DevEco CLI / DevEco Code**（华为面向鸿蒙的 OpenCode 分支，npm `@deveco/deveco-code`）已经登录的
DeepSeek / GLM 等模型接进 **magpie**，provider id 为 `deveco`。

它不重新做一次浏览器登录，而是直接读取 DevEco CLI 保存在本机的 HUAWEI ID 凭据（`token.enc`），
因此 magpie 和 DevEco CLI 共用同一个账号、同一份额度。适合“我本机已经登录了 deveco，想让 magpie 也用它”的场景。

> **非官方**，与华为及 DevEco Code 无关。接口和请求头来自 DevEco Code 0.3.1-stable 的 MIT 源码及社区插件
> `@magpie-community/opencode-deveco-auth`，可能不符合华为条款，接口也可能变更，风险自负。

## 安装

先按 [DevEco CLI 安装与登录指南](docs/devecocli-setup.md) 安装 `devecocli` 并完成华为账号登录、同步凭据；
本插件复用该登录态，不会自己弹浏览器。

```sh
cd magpie-deveco-local
magpie plugin add "$PWD"
magpie plugin login deveco
```

`magpie plugin login deveco` 会列出两种登录方式，选第一个：

- **Use DevEco CLI's sign-in on this computer** —— 读取本机 DevEco CLI 的登录，不需要浏览器；
- Sign in with HUAWEI ID —— 原来的浏览器登录（备用）。

如果命令行无法选择，也可以：

```sh
magpie plugin login deveco "Use DevEco CLI's sign-in on this computer"
```

（具体 method 参数以 `magpie plugin login` 的提示为准。）

## 它读取什么

DevEco CLI 的登录凭据是加密的，插件按 DevEco CLI 自己的 `LocalCrypto`（AES-256-GCM）解密：

- `~/.config/deveco/token.dek` —— 数据密钥（DEK），被 `keys/<kekId>.bin` 里的 KEK 封装；
- `~/.config/deveco/keys/kek-v*.bin`（部分版本在 `~/.local/share/deveco/keys/`）；
- `~/.config/deveco/token.enc` —— 解密后是 HUAWEI ID 的 JWT，也就是长期凭据。

拿到 JWT 后，插件用 DevEco Code 自己的 `authrouter/auth/api/jwToken/check` 换取 30 分钟有效的 access token，
并把它作为 magpie 的 `refresh` 凭据；magpie 会在到期前 5 分钟自动续期。插件不会修改 DevEco CLI 的任何文件。

CLI 写出的凭据在 `~/.config/deveco-cli/`，与本插件读取的 `~/.config/deveco/` 路径不同，需要复制一次；
具体命令见 [DevEco CLI 安装与登录指南](docs/devecocli-setup.md) 第 3 节。

前提与 DevEco Code 相同：中国大陆华为账号、已完成实名认证、已同意 DevEco Code 的产品协议，并且不在欧洲时区使用。

## 工作方式

- **模型列表**：`GET {studio}/codeGenie/modelConfig`，即账号自己的模型列表；
- **对话**：OpenAI chat completions，`{studio}/sse/codeGenie/maas/v2`，按 DevEco Code 0.3.1-stable 的请求头
  （`Session-Id`、`x-deveco-session`、`x-deveco-task`、`Chat-Id`、`User-Agent: deveco/0.3.1-stable` 等）；
- **用量**：`codeGenie/credit/query`，未开通积分时回退到 `queryUsageQuota` 的小时/周/月额度；
- 非流式请求自动改写为 `/no-stream/chat/completions`；流式结束后调用 `exitSessionQueue`，与 DevEco Code 一致。

## 沙盒测试

插件支持 `DEVECO_LOCAL_HOME` 环境变量，让沙盒里的 magpie 读取真实用户的 DevEco 文件（仅用于调试）：

```sh
sb=$(mktemp -d)
m() {
  env -i PATH="$PATH" HOME="$sb" XDG_CONFIG_HOME="$sb/.config" XDG_CACHE_HOME="$sb/.cache" \
    DEVECO_LOCAL_HOME="$HOME" MAGPIE_ADDR=127.0.0.1:3499 \
    /Applications/magpie.app/Contents/MacOS/magpie "$@"
}
m plugin add "$PWD" </dev/null
printf '1\n' | m plugin login deveco
```

## 来源与许可

本目录基于 [magpie-community/plugins](https://github.com/magpie-community/plugins) 的
`packages/deveco`（MIT）修改，增加了读取本机 DevEco CLI 登录的方法；原有模型、请求、用量逻辑未改。
LICENSE 保留上游版权声明。

GitHub: <https://github.com/akasakariko/magpie-deveco-local>
