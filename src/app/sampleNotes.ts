import {fresh,type Snapshot} from '../features/workflow/model'
import {moveDays} from '../features/workflow/calendar'

// 仅本机演示，使用上海工作日。
export function sampleNotes(day:string,projects:Snapshot['projects']) {
  const examples=[
    [0,'10:32','组会讨论记录\n下周汇报以研究结果为主，方法部分精简到两页。\n\n论文修改\n1. 补充近三年的相关文献，完善引言。\n2. 统一图 2 和图 3 的配色与坐标轴单位。\n3. 在讨论部分说明样本量的局限性。\n\n下次组会前\n整理好修改稿，周四前发给导师。'],
    [3,'14:10','论文修改清单\n统一参考文献格式，核对图表编号'],
    [0,'09:45','文献阅读思路\n整理近三年综述中的研究方法'],
    [0,'08:26','临时备忘\n打印两份开题报告'],
    [1,'20:16','图表配色参考\n主色用深蓝，辅助色用浅灰'],
    [1,'15:30','下周安排\n周三下午和导师讨论初稿'],
    [2,'13:30','组会讨论记录\n复盘上周问卷回收情况，补全样本信息。'],
    [3,'16:00','\n  课程安排\n\n周五下午研讨课，带上阅读笔记。'],
    [5,'17:05','统计方法 [Review]\n检查附录中的置信区间。'],
    [6,'08:35','记得带转接线'],
    [8,'18:40','文献摘录\n'+Array.from({length:40},(_,i)=>'第 '+(i+1)+' 篇 · 记录研究背景、分析方法和待讨论的问题。').join('\n\n')],
    [12,'16:20','学期总结\n整理读书笔记与课程材料。'],
    [365,'11:00','年度计划\n梳理需要补充的参考资料。'],
  ] as const
  const [paper,lab,archived]=projects
  const links:Record<number,[string,string[]]>={
    0:[paper.id,['组会','论文']],1:[paper.id,['论文','待核对']],2:[paper.id,['文献']],
    4:[lab.id,['组会','图表']],6:[archived.id,['组会','调研']],8:[lab.id,['待核对']],
  }
  return examples.map(([days,time,body],i)=>({
    ...fresh('notes',{body,is_pinned:i<2,project_id:links[i]?.[0]??null,tags:links[i]?.[1]??[]}),version:1,
    updated_at:new Date(Math.min(Date.now()-i*60000-1000,Date.parse(moveDays(day,-days)+'T'+time+':00+08:00'))).toISOString(),
  }))
}
