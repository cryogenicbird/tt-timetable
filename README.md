# TimetableApp 课表 App

一款 React Native 安卓课表应用：导入文本或课表文件（xlsx / xls / ICS / PDF / 截图），按周展示课程，支持手势切周、相册背景、时段/外观自定义、课程管理、AI 调课助手，以及基于自建后端的天气预警与十天天气页。

## 功能

### 课表核心

- **文件课表导入**：选择 xlsx / xls / ICS / PDF / png / jpg，上传后端按内容识别；xlsx/xls/ICS/文本 PDF 走确定性抽取或 LLM 归一化，图片/扫描版 PDF 走可选 VLM
  - 导入结果先进入预览，显示 `warnings` / `needsReview`，**不自动保存**，必须人工确认
  - PDF 会尝试按坐标恢复星期列；无法恢复时会提示人工核对，不会静默把所有课归到周一
  - 上传文件名会转成安全的 ASCII 名称（如 `timetable.pdf`），规避 React Native FormData 的 RFC 5987 `filename*` 问题
- **文本课表导入**：按固定格式粘贴课表文本（支持格式校验，错误行会明确提示）
- **周视图课表**：7 列 × 13 节网格，课程格子按节次绝对定位，午休自动留空
- **手势切周**：左右滑动切换周数（PanResponder 横向手势），拖动时课表跟手平移，松手弹簧回弹
- **开学日期语义**：设置的是“开学日期”，**该日期所在周为第一周**；程序自动取所在周周一作为第一周周一
  - 例：输入 `2026.9.1`（周二）→ 第一周周一 `2026.8.31` → 第二周周二为 `2026.9.8`
  - 传给后端 ICS 映射的 `semesterStartDate` 也会换算成第一周周一
- **自动定位当前周**：启动时按“第一周周一 + 今天日期”计算当前周
- **相册背景**：读取手机 "bg" 相册随机选图做背景，无图时使用纯色背景
- **时间线**：本周有课的节次自动绘制虚线时间标记（Set 去重，同节次多课程只画一条）

### 自定义

- **时段设置**：11 个时段开始时间与课时长度全自定义，AsyncStorage 持久化，重启恢复
- **外观设置**：课程格透明度、时间标记显隐、天气页底衬透明度（滑块实时预览）

### 课程管理

- **详情 / 编辑**：点击课程格查看详情，编辑课程名/教师/地点（副本编辑，保存才写回）
- **删除**：整门删除（同名同时间所有分段一起删）或“只删这一格”（跨周课程按周拆分为前后两段，适配老师临时放假）

### AI 调课助手

- 通过 `/agent/chat` 查询、新增、移动、删除课程
- 服务端校验冲突和非法动作，返回提案 diff；前端展示候选变更并二次确认，不自动落盘
- 支持长期记忆与多轮上下文；接口错误码 4005（全局 Token 预算）/ 4006（用户日限额）/ 4007（成本保护不可用）有明确提示

### 天气（依赖自建后端，见 [weather-server](https://github.com/cryogenicbird/weather-server)）

- **定位**：Android 定位权限申请，成功后经纬度本地记忆（AsyncStorage），定位失败回退上次坐标
- **课程格天气预警**：按课程时间窗（±20 分钟）匹配逐小时预报，降水概率 >60% 显示"图标！"、30~60% 显示"图标？"（雷暴/雨/雪/冰区分图标）
- **天气页**：下滑进入。十天列表每行 = 日期 + 单日代表图标 + 全天温度极值（单日图标算法：早 8~晚 10 窗口、坏天气优先、无降水看云量）；上方单日 24 小时图标详情图可横向滑动，点击日期行切换查看天
- **手动定位**：天气页点坐标可手动输入经纬度查天气（格式校验 + 持久化）
- **数据新鲜度**：天气页显示"X 分钟前更新"，每 60 秒自动刷新

### 账号系统（依赖后端 [weather-server](https://github.com/cryogenicbird/weather-server)）

- **注册 / 登录**：BCrypt 密码哈希入库（后端 MyBatis + MySQL），登录返回一年期 JWT
- **接口鉴权**：App 持久化 token（AsyncStorage），每个请求带 `Authorization: Bearer`；后端 HandlerInterceptor 验签（Ed25519）+ 过期检查，未登录 401
- **限流**：后端固定窗口限流（60 次/分，超限 429）

## 技术栈

- React Native 0.74.3 + React 18.2.0 + TypeScript
- @react-native-async-storage/async-storage（持久化）
- @react-native-camera-roll/camera-roll（相册背景）
- @react-native-community/slider（透明度滑块；4.5.7 兼容旧架构）
- @react-native-community/geolocation（定位）
- react-native-document-picker（文件选择）
- Jest + @testing-library/react-native（原生模块 mock）
- 后端：Java 21 / Spring Boot（独立仓库 [weather-server](https://github.com/cryogenicbird/weather-server)：Ed25519 JWT、接口鉴权、限流、成本保护、课表导入、AI 调课）

## 运行

```bash
npm install
npm run android        # 需要连接设备或模拟器
```

接口地址在 `src/api/config.ts` 的 `API_BASE_URL`。默认指向公网后端；本地联调时改为 `http://localhost:8080` 并执行 `adb reverse tcp:8080 tcp:8080`。

## 打包（release APK）

```bash
cd android
./gradlew.bat assembleRelease
# 产物：android/app/build/outputs/apk/release/app-release.apk
```

> 签名信息在 `android/keystore.properties` 中（不入库）；需自行准备 `android/app/my-release-key.keystore`。

## 课表文本格式

每行一个课程，空格分隔，共 6 段：

```
周一 C语言程序设计 王老师 1-2节 D1211 3-7周
```

| 段 | 含义 | 示例 |
|---|---|---|
| 1 | 星期（周一~周日） | 周一 |
| 2 | 课程名 | C语言程序设计 |
| 3 | 教师 | 王老师 |
| 4 | 节次范围 | 1-2节 |
| 5 | 教室 | D1211 |
| 6 | 周次范围 | 3-7周 |

## 目录结构

```
├── App.tsx                      # 根组件
├── index.js                     # RN 入口（AppRegistry 注册）
└── src/
    ├── api/
    │   ├── config.ts            # API_BASE_URL
    │   └── timetable.ts         # 文件导入接口与安全上传文件名
    ├── screens/
    │   ├── TimetableScreen.tsx  # 主页面（状态中枢 + 课表渲染）
    │   ├── styles.ts            # 全部样式
    │   └── timetable/           # 天气页、Agent 聊天弹窗等
    ├── component/
    │   └── BaseModal.tsx        # 通用弹窗组件
    └── utils/
        ├── parseTextTimetable.ts  # 课表文本解析
        ├── semesterDate.ts        # 开学日期 → 第一周周一 / 当前周
        ├── loadFolderImages.ts    # 相册读取
        └── hasAndroidPermission.ts# 相册权限
```

## 测试与 CI

```bash
npm test          # Jest：App 冒烟 + 上传文件名 + 开学日期语义
npx tsc --noEmit  # TypeScript 类型检查
npx eslint .      # 代码风格检查
```

当前有 7 个 Jest 测试（包含文件名安全性、2026.9.1 → 2026.8.31、第二周 9.8 等回归用例）。

每次 push 到 main，GitHub Actions 自动跑类型检查 + 测试（见仓库 Actions 标签页）。
