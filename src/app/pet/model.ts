export const actions = {
  idle: ['待机', '默认循环'],
  relax: ['放松', '鼠标悬停'],
  attack: ['攻击', '单击'],
  cast: ['施法', '双击或完成任务'],
  hurt: ['受击', '连续点击三次'],
  rest: ['休息', '静置两分钟或番茄钟休息'],
  focus: ['专注', '番茄钟专注中'],
  tired: ['疲惫', '深夜 23:00 至 06:00'],
  beam: ['超能光束', '长按蓄力，松开发射'],
} as const
export type Material = keyof typeof actions
// 光束由施法动作和特效合成，没有独立的角色 WebP。
export type Action = Exclude<Material,'beam'>
export const keys = Object.keys(actions) as Material[]
export type Phase = 'focus' | 'rest' | null
export type Clip = { file: File, duration: number, poster?: Blob }
export type Profile = {
  size: number, show: boolean, interact: boolean, sync: boolean,
  clips: Partial<Record<Material, Clip>>,
}
declare const __DEFECT_PET__: boolean
export const hasDefect = typeof __DEFECT_PET__ !== 'undefined' && __DEFECT_PET__
declare const __HYPERBEAM__:boolean
export const hasBeam=typeof __HYPERBEAM__!=='undefined' && __HYPERBEAM__
export const holdMs=320, fullMs=1500, shotMs=1400
export function powerAt(ms:number){
  return Math.min(1,Math.max(0,(ms-holdMs)/(fullMs-holdMs)))
}
export const motionNames:Record<Action,string> = {
  idle:'战斗待机', relax:'垂手放松', attack:'伸臂攻击', cast:'举手施法', hurt:'后仰受击',
  rest:'营火 · 暖黄', focus:'营火 · 冰蓝', tired:'低生命值',
}
export const gestureMs:Partial<Record<Action,number>>={attack:1500,cast:1233,hurt:733}
export const defaults: Profile = {size:120, show:true, interact:true, sync:true, clips:{}}
export const builtIn = import.meta.env.BASE_URL + 'local-pet/defect/'
export const accept = '.png,.gif,.webp,.mp4,.webm'

export function currentAction(profile:Profile, phase:Phase, gesture:Action|null, hover:boolean, resting:boolean, hour:number):Action {
  if (profile.sync && phase) return phase
  if (!profile.interact) return 'idle'
  if (gesture) return gesture
  if (hover) return 'relax'
  if (resting) return 'rest'
  return (hour >= 23 || hour < 6) && (profile.clips.tired || originalMotion(profile,'tired')) ? 'tired' : 'idle'
}

export function resolveClip(profile:Profile, action:Material) {
  if(action==='beam')return profile.clips.beam
  return profile.clips[action] ?? profile.clips.idle
}

export function originalMotion(profile:Profile,action:Action,available=hasDefect) {
  return available && !resolveClip(profile,action)
}

export function responseDuration(profile:Profile,action:Material,available=hasDefect) {
  if(action==='beam')return (profile.clips.beam?.duration || shotMs/1000)*1000
  if(originalMotion(profile,action,available))return gestureMs[action]??1800
  return (profile.clips[action]?.duration || 1.8)*1000
}

export function gestureFor(count:number):Action {
  return count === 1 ? 'attack' : count === 2 ? 'cast' : 'hurt'
}

export function mediaType(bytes:Uint8Array) {
  const tag=(i:number,len:number)=>String.fromCharCode(...bytes.subarray(i,i+len))
  if (tag(0,4)==='RIFF' && tag(8,4)==='WEBP') return 'image/webp'
  if (tag(0,6)==='GIF89a' || tag(0,6)==='GIF87a') return 'image/gif'
  if (tag(0,8)==='\x89PNG\r\n\x1a\n') return 'image/png'
  if (tag(4,4)==='ftyp') return 'video/mp4'
  if (tag(0,4)==='\x1a\x45\xdf\xa3') return 'video/webm'
  return null
}

export async function validateClip(input:File):Promise<Clip> {
  const type = mediaType(new Uint8Array(await input.slice(0,12).arrayBuffer()))
  if (!type) throw Error('请选择 PNG、WebP、GIF、MP4 或 WebM 文件。')
  // 部分浏览器能把只有逻辑屏幕头的截断 GIF 解码为空白帧。
  if (type==='image/gif' && (input.size<27 || new Uint8Array(await input.slice(-1).arrayBuffer())[0]!==0x3b)) {
    throw Error('GIF 文件不完整，原素材已保留。')
  }
  const file = input.type===type ? input : new File([input],input.name,{type})
  const url=URL.createObjectURL(file)
  const video=type.startsWith('video/') ? document.createElement('video') : null
  const element=video ?? new Image()
  try {
    return await new Promise<Clip>((resolve,reject)=>{
      const timer=window.setTimeout(()=>reject(Error('读取超时，请换一个文件或重试。')),15000)
      function failed(){
        clearTimeout(timer)
        reject(Error('无法播放此文件，请检查内容和编码。原素材已保留。'))
      }
      function decoded(width:number,height:number,duration:number){
        if(!width||!height)return failed()
        const canvas=document.createElement('canvas')
        const scale=Math.min(1,512/Math.max(width,height))
        canvas.width=Math.max(1,Math.round(width*scale))
        canvas.height=Math.max(1,Math.round(height*scale))
        try {
          canvas.getContext('2d')!.drawImage(element,0,0,canvas.width,canvas.height)
          canvas.toBlob(poster=>{
            if(!poster)return failed()
            clearTimeout(timer)
            resolve({file,duration,poster})
          })
        } catch {failed()}
      }
      element.onerror=failed
      if (video) {
        video.muted=true
        video.playsInline=true
        video.preload='auto'
        video.onloadeddata=()=>{
          decoded(video.videoWidth,video.videoHeight,Number.isFinite(video.duration)?video.duration:0)
        }
      } else {
        const image=element as HTMLImageElement
        image.onload=()=>image.decode().then(()=>decoded(image.naturalWidth,image.naturalHeight,0),failed)
      }
      element.src=url
    })
  } finally {
    element.onerror=element.onload=null
    if (video) {video.onloadeddata=null;video.removeAttribute('src');video.load()}
    URL.revokeObjectURL(url)
  }
}
