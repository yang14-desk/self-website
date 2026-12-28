import qingzhi from '../qingzhi.svg?no-inline'

export function Brand({ onClick }: { onClick: () => void }) {
  return <a className="brand" href="#/" onClick={onClick}>
    <img src={qingzhi} width="34" height="34" alt="" />楊的工作台
  </a>
}
