export function requestError(message, code = 'INVALID_ARGUMENT') {
  return Object.assign(new Error(message), { code })
}
