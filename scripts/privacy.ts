// 日志和站点产物共用。只返回判定，避免出错时把命中内容打印到日志。
export function hasPrivateData(source:string) {
  return /-----BEGIN .*PRIVATE KEY|gh[pousr]_[a-z0-9]{30,}|github_pat_\w{20,}|sb_secret_[\w-]|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{12,}|PRIVATE_NOTE_CANARY/i.test(source)
}
