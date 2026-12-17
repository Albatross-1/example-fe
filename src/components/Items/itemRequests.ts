import { isAxiosError } from "axios"

import { type ItemCreate, ItemsService } from "@/client"

const retryWindowMs = 45_000
const pendingLifetimeMs = 15 * 60_000
const pendingSlot = "albatross.pending-item"

export function isTemporaryFailure(error: unknown) {
  if (!isAxiosError(error)) return false
  if (error.response) return [502, 503, 504].includes(error.response.status)
  return ["ERR_NETWORK", "ECONNABORTED", "ETIMEDOUT"].includes(error.code ?? "")
}

export function retryDelay(attempt: number) {
  return Math.min(1000 * 2 ** attempt, 4000) + Math.random() * 250
}

function requestId() {
  // HTTP 실습 주소에서는 randomUUID를 지원하지 않는 브라우저도 있다.
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("")
}

type PendingItem = { fingerprint: string; key: string; expires: number }
let pending: PendingItem | undefined

async function identifySubmission(token: string, body: ItemCreate) {
  const input = JSON.stringify([token, body.title, body.description ?? null])
  // 새로고침 후에도 같은 요청을 찾을 수 있도록 탭에 해시와 키만 남긴다.
  const digest =
    crypto.subtle &&
    (await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)))
  const fingerprint = digest
    ? Array.from(new Uint8Array(digest)).join(".")
    : input
  let saved = pending
  try {
    if (digest && !saved)
      saved = JSON.parse(sessionStorage.getItem(pendingSlot) ?? "null")
  } catch {
    // 저장소를 차단한 브라우저에서는 이 탭의 메모리만 사용한다.
  }
  if (saved?.fingerprint === fingerprint && saved.expires > Date.now()) {
    pending = saved
    return saved
  }
  const next = {
    fingerprint,
    key: requestId(),
    expires: Date.now() + pendingLifetimeMs,
  }
  pending = next
  if (digest) {
    try {
      sessionStorage.setItem(pendingSlot, JSON.stringify(next))
    } catch {
      // 메모리에 남은 키를 재사용한다.
    }
  }
  return next
}

export async function submitItem(body: ItemCreate, onRetry: () => void) {
  const token = localStorage.getItem("access_token")
  if (!token) throw new Error("Sign in before saving this item.")
  const submission = await identifySubmission(token, body)
  const deadline = Date.now() + retryWindowMs
  for (let attempt = 0; ; attempt++) {
    if (localStorage.getItem("access_token") !== token) {
      throw new Error("Your session changed. Sign in again.")
    }
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new ItemSaveUnconfirmed()
    try {
      const result = await ItemsService.createItem({
        body,
        auth: token,
        headers: { "Idempotency-Key": submission.key },
        timeout: Math.min(10000, remaining),
      })
      if (pending === submission) {
        pending = undefined
        try {
          sessionStorage.removeItem(pendingSlot)
        } catch {
          // 이미 저장된 Item을 저장소 오류 때문에 다시 전송하지 않는다.
        }
      }
      return result
    } catch (error) {
      if (!isTemporaryFailure(error)) throw error
      const delay = retryDelay(attempt)
      if (Date.now() + delay >= deadline) throw new ItemSaveUnconfirmed()
      onRetry()
      await new Promise((resolve) => window.setTimeout(resolve, delay))
    }
  }
}

export class ItemSaveUnconfirmed extends Error {}
