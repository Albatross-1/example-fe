import assert from "node:assert/strict"
import test from "node:test"
import { hasInvalidSession, retryApiRead } from "../src/apiPolicy.ts"

const responseError = (status, data) => ({
  isAxiosError: true,
  response: { status, data },
})

test("an ALB or WAF failure preserves the session", () => {
  assert.equal(hasInvalidSession(responseError(503)), false)
  assert.equal(
    hasInvalidSession(responseError(403, "<html>Forbidden</html>")),
    false,
  )
  assert.equal(
    hasInvalidSession(responseError(403, { detail: "Not enough permissions" })),
    false,
  )
  assert.equal(hasInvalidSession(responseError(401)), true)
  assert.equal(
    hasInvalidSession(
      responseError(403, { detail: "Could not validate credentials" }),
    ),
    true,
  )
})

test("only transient read failures are retried up to twice", () => {
  for (const status of [502, 503, 504]) {
    assert.equal(retryApiRead(0, responseError(status)), true)
    assert.equal(retryApiRead(1, responseError(status)), true)
    assert.equal(retryApiRead(2, responseError(status)), false)
  }
  for (const status of [400, 401, 403, 404, 500]) {
    assert.equal(retryApiRead(0, responseError(status)), false)
  }
  assert.equal(
    retryApiRead(0, { isAxiosError: true, code: "ERR_NETWORK" }),
    true,
  )
  assert.equal(
    retryApiRead(0, { isAxiosError: true, code: "ERR_CANCELED" }),
    false,
  )
})
