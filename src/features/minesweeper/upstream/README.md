# 规则和输入代码来源

固定 [1cto/minesweeper 72cf5bc594b9496d5c46ababfd51b4325565cc15](https://github.com/1cto/minesweeper/tree/72cf5bc594b9496d5c46ababfd51b4325565cc15)，[MIT 原文](LICENSE) 随弹窗显示。以下路径均相对该提交。未引入应用外壳、图像或构建工具。升级时逐文件比对并复跑测试。

| 原路径 | 本地文件与改动 | 测试 |
| --- | --- | --- |
| LICENSE | 原文 | public.spec.ts 核对弹窗全文 |
| src/engine/game.ts | engine/game.ts 原样 | 下列五项规则测试、model.test.ts |
| src/ui/press.ts | ui/press.ts 原样 | press.test.ts |
| src/ui/touch.ts | ui/touch.ts 原样 | model.test.ts、public.spec.ts |
| src/engine/game.test.ts | 同名，仅调整导入 | 棋盘及翻开 |
| src/engine/chord.test.ts | 同名，仅调整导入 | 快开 |
| src/engine/difficulties.test.ts | 同名，仅调整导入 | 难度 |
| src/engine/endOfGame.test.ts | 同名，仅调整导入 | 终局 |
| src/engine/timer.test.ts | 同名，仅调整导入 | 时间 |
| src/engine/testHelpers.ts | 同名，仅调整导入 | 上述规则及按压测试共用 |
| src/ui/press.test.ts | 同名，仅调整导入 | 鼠标按压 |

测试及辅助函数位于 [tests/minesweeper](../../../../tests/minesweeper/)。触屏补测、会话、界面、样式和像素图形由工作台实现。
