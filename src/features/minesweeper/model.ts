import { cellView, difficultyOf, statusOf, type Difficulty, type Game } from './upstream/engine/game'

export function custom(w:string, h:string, m:string): Difficulty | string {
  const width=Number(w), height=Number(h), mines=Number(m)
  if (!/^\d+$/.test(w) || width<9 || width>30) return '宽度须为 9–30 的整数'
  if (!/^\d+$/.test(h) || height<9 || height>24) return '高度须为 9–24 的整数'
  if (!/^\d+$/.test(m) || mines<1 || mines>=width*height) return '雷数须为 1–'+(width*height-1)+' 的整数'
  return {name:'Custom',width,height,mines}
}

export function occupied(game:Game) {
  const status=statusOf(game)
  if (status!=='ready') return status==='playing'
  const {width,height}=difficultyOf(game)
  for(let row=0;row<height;row++) for(let col=0;col<width;col++) {
    if(cellView(game,{row,col}).kind!=='hidden') return true
  }
  return false
}

export function digits(n:number) {
  return n<0 ? '-'+String(-n).padStart(2,'0') : String(n).padStart(3,'0')
}
