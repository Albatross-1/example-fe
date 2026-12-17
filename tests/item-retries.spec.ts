import { expect, type Page, test } from "@playwright/test"

import { randomItemTitle } from "./utils/random"

const items = /\/api\/v1\/items\/(\?.*)?$/

async function enterItem(page: Page, title: string) {
  await page.goto("/items")
  await page.getByRole("button", { name: "Add Item" }).click()
  await page.getByPlaceholder("Title").fill(title)
}

test("one click survives a writer change and a lost commit response", async ({
  page,
}) => {
  const title = randomItemTitle()
  const keys: string[] = []
  let committedId: string | undefined
  await page.route(items, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    keys.push(route.request().headers()["idempotency-key"])
    if (keys.length === 1) return route.fulfill({ status: 503 })
    const response = await route.fetch()
    expect(response.status()).toBe(200)
    const { id } = await response.json()
    if (keys.length === 2) {
      // 실제 API는 커밋했고 브라우저는 응답을 받지 못했다.
      committedId = id
      return route.abort("connectionreset")
    }
    expect(id).toBe(committedId)
    return route.fulfill({ response })
  })

  await enterItem(page, title)
  const dialog = page.getByRole("dialog")
  await dialog.locator("form").evaluate((node: HTMLFormElement) => {
    node.requestSubmit()
    node.requestSubmit()
  })
  await expect(dialog.getByText(/Reconnecting/)).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Saving…" })).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeVisible()
  await expect(page.getByText("Item created successfully")).toBeVisible({
    timeout: 15000,
  })
  expect(keys).toHaveLength(3)
  expect(keys[0]).toBeTruthy()
  expect(new Set(keys).size).toBe(1)
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1)
})

test("reloading an unconfirmed save reuses its key, a new save gets a new key", async ({
  page,
}) => {
  const title = randomItemTitle()
  const keys: string[] = []
  await page.route(items, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    keys.push(route.request().headers()["idempotency-key"])
    if (keys.length === 1) {
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      return route.fulfill({ status: 504 })
    }
    return route.continue()
  })
  await enterItem(page, title)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText(/Reconnecting/)).toBeVisible()
  await enterItem(page, title)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Item created successfully")).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1)
  await enterItem(page, title)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(2)
  expect(keys).toHaveLength(3)
  expect(keys[1]).toBe(keys[0])
  expect(keys[2]).not.toBe(keys[0])
})

test("a conflicting request is not retried", async ({ page }) => {
  let requests = 0
  await page.route(items, (route) => {
    if (route.request().method() !== "POST") return route.continue()
    requests++
    return route.fulfill({ status: 409, json: { detail: "Key conflict" } })
  })
  await enterItem(page, randomItemTitle())
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Key conflict")).toBeVisible()
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled()
  expect(requests).toBe(1)
})

test("an unconfirmed save keeps the form and the same key for manual retry", async ({
  page,
}) => {
  const title = randomItemTitle()
  const keys: string[] = []
  await page.clock.install()
  await page.route(items, async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    keys.push(route.request().headers()["idempotency-key"])
    if (keys.length === 1) {
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      return route.fulfill({ status: 502 })
    }
    return route.continue()
  })
  await enterItem(page, title)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText(/Reconnecting/)).toBeVisible()
  await page.clock.fastForward(46000)
  await expect(page.getByText(/Save not confirmed/)).toBeVisible()
  await expect(page.getByPlaceholder("Title")).toHaveValue(title)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Item created successfully")).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBe(keys[1])
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1)
})

test("a temporary list failure retries the GET without another POST", async ({
  page,
}) => {
  const title = randomItemTitle()
  let creates = 0
  let refreshes = 0
  await enterItem(page, title)
  await page.route(items, (route) => {
    if (route.request().method() === "POST") creates++
    else if (creates > 0 && ++refreshes === 1)
      return route.fulfill({ status: 503 })
    return route.continue()
  })
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("row").filter({ hasText: title })).toHaveCount(1)
  expect(creates).toBe(1)
  expect(refreshes).toBeGreaterThanOrEqual(2)
})
