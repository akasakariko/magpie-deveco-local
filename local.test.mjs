// Tests for the one addition this local fork makes: reading the JWT DevEco
// CLI already saved, without a browser sign-in.
import { describe, expect, test } from "bun:test"
import { createCipheriv, randomBytes } from "node:crypto"
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { localSignedIn, readLocalJwt, _internal } from "./index.mjs"
const { createPlugin } = _internal

function seal(plain, key, field = "ciphertext") {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()])
  return {
    version: 1,
    algorithm: "aes-256-gcm",
    [field]: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    timeStamp: Date.now(),
  }
}

function makeJwt(payload) {
  const enc = (value) => Buffer.from(JSON.stringify(value)).toString("base64url")
  return `${enc({ alg: "HS256", type: "jwtv1" })}.${enc(payload)}.sig`
}

async function fixture({ exp = Math.floor(Date.now() / 1000) + 3600 } = {}) {
  const home = await mkdtemp(join(tmpdir(), "deveco-local-"))
  const config = join(home, ".config", "deveco")
  const data = join(home, ".local", "share", "deveco")
  await mkdir(join(config, "keys"), { recursive: true })
  await mkdir(data, { recursive: true })
  const kek = randomBytes(32)
  const dek = randomBytes(32)
  await writeFile(join(config, "keys", "kek-v1.bin"), kek)
  await writeFile(join(config, "token.dek"), JSON.stringify({ ...seal(dek, kek, "encryptedDek"), kekId: "kek-v1" }))
  const token = makeJwt({ userId: "u1", userName: "tester", exp })
  await writeFile(join(config, "token.enc"), JSON.stringify(seal(Buffer.from(token), dek)))
  return { home, data, token }
}

describe("DevEco CLI sign-in", () => {
  test("decrypts the JWT DevEco CLI saved", async () => {
    const { home, token } = await fixture()
    expect(readLocalJwt({ home })).toBe(token)
  })

  test("finds the KEK beside auth.json too", async () => {
    const { home, data, token } = await fixture()
    const config = join(home, ".config", "deveco")
    await mkdir(join(data, "keys"), { recursive: true })
    await writeFile(join(data, "keys", "kek-v1.bin"), Buffer.from(await Bun.file(join(config, "keys", "kek-v1.bin")).arrayBuffer()))
    await rm(join(config, "keys", "kek-v1.bin"))
    expect(readLocalJwt({ home })).toBe(token)
  })

  test("turns the JWT into the oauth record magpie stores", async () => {
    const { home, token } = await fixture()
    const access = "a".repeat(136)
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url: String(url), refresh: init?.headers?.refresh })
      return new Response(JSON.stringify({ status: true, userInfo: { accessToken: access, realName: true, nationalCode: "CN" } }), { status: 200 })
    }
    const auth = await localSignedIn(fetchImpl, Date.now(), { home })
    expect(auth).toMatchObject({ type: "success", access, refresh: token, accountId: "u1", username: "tester" })
    expect(auth.expires).toBeGreaterThan(Date.now())
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toContain("/authrouter/auth/api/jwToken/check")
    expect(calls[0].refresh).toBe("false")
  })

  test("refuses an expired JWT without asking Huawei", async () => {
    const { home } = await fixture({ exp: Math.floor(Date.now() / 1000) - 60 })
    let called = false
    const fetchImpl = async () => {
      called = true
      return new Response("{}")
    }
    await expect(localSignedIn(fetchImpl, Date.now(), { home })).rejects.toThrow("expired")
    expect(called).toBe(false)
  })

  test("says where the missing sign-in was expected", async () => {
    const home = await mkdtemp(join(tmpdir(), "deveco-local-empty-"))
    await mkdir(join(home, ".config", "deveco"), { recursive: true })
    expect(() => readLocalJwt({ home })).toThrow("token.dek")
  })

  test("renews an expired access token from the local JWT", async () => {
    const { home, token } = await fixture()
    const access = "b".repeat(136)
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url: String(url), refresh: init?.headers?.refresh })
      if (String(url).includes("/authrouter/auth/api/jwToken/check"))
        return new Response(JSON.stringify({ status: true, userInfo: { accessToken: access, realName: true, nationalCode: "CN" } }), { status: 200 })
      return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ok" } }] }), { status: 200 })
    }
    const auth = await localSignedIn(fetchImpl, Date.now(), { home })
    const plugin = createPlugin({ fetchImpl, timezone: () => "Asia/Shanghai" })
    const loaded = await plugin.auth.loader(async () => ({ ...auth, type: "oauth", access: "stale", expires: Date.now() - 1 }))
    const res = await loaded.fetch("https://cn.devecostudio.huawei.com/sse/codeGenie/maas/v2/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-session-affinity": "test-session" },
      body: JSON.stringify({ model: "DeepSeek-V4.1-Flash-1017", messages: [{ role: "user", content: "hi" }], stream: false }),
    })
    expect(res.status).toBe(200)
    expect(calls.some((call) => call.refresh === "true")).toBe(true)
  })
})
