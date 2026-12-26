export const listViews = {
  '#/tasks':'今日', '#/tasks/future':'未来', '#/tasks/all':'全部',
  '#/tasks/done':'已完成',
}
export const taskViews={...listViews,'#/tasks/projects':'课题'}
const allowed = new Set(['#/','#/bookmarks','#/deadlines','#/notes','#/focus','#/account', ...Object.keys(taskViews)])
export function ownerRoute(hash: string) {
  return allowed.has(hash) ? hash : '#/'
}
