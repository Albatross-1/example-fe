import { isAxiosError } from "axios"

export function hasInvalidSession(error: unknown) {
  if (!isAxiosError(error)) return false
  const response = error.response
  return (
    response?.status === 401 ||
    (response?.status === 403 &&
      response.data?.detail === "Could not validate credentials")
  )
}

export function retryApiRead(failureCount: number, error: unknown) {
  if (
    failureCount >= 2 ||
    !isAxiosError(error) ||
    error.code === "ERR_CANCELED"
  ) {
    return false
  }
  const status = error.response?.status
  return status
    ? [502, 503, 504].includes(status)
    : error.code === "ERR_NETWORK"
}
