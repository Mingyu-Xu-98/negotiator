# 谈判道场 (Deal Dojo) - 实时谈判模拟器

基于哈佛经典谈判术的 AI 谈判练习平台，帮助你在安全的环境中提升谈判技巧。

## 功能特点

### 丰富的谈判场景
- **20+ 预设场景**：涵盖商务、生活、职场等多种场景
- **价值型谈判**：二手车、薪资、供应商、租房、并购等
- **利益型谈判**：橙子之争、邻里纠纷、项目延期、资源争夺等
- **困难模式**：8 个高难度场景，回合数更少、对手更强硬
- **自定义场景**：支持创建和 AI 随机生成场景

### 智能 AI 对手
- 基于场景角色设定的动态响应
- 运用各种谈判策略（锚定效应、高权威、情感施压等）
- 实时关系和价值追踪

### 哈佛谈判术分析
- **实时技能识别**：识别你使用的谈判技巧
- **AI 深度分析**：谈判结束后提供专业分析报告
- **五大原则评分**：
  - 人事分离（把人和问题分开）
  - 利益聚焦（关注利益而非立场）
  - 双赢方案（创造互利选项）
  - 客观标准（使用客观依据）
  - BATNA 运用（最佳替代方案）

### 界面特点
- 金融终端风格深色界面
- 实时 HUD 仪表盘
- 对话历史和进度追踪
- 响应式设计，支持移动端

## 技术栈

- **后端**：FastAPI (Python 3.10+)
- **前端**：Vanilla JavaScript + Tailwind CSS (CDN)
- **AI 模型**：GLM-4.7（通过 LiteLLM 代理，兼容 OpenAI API 格式）
- **模板**：Jinja2
- **部署**：Docker Compose

## 快速开始

### 方式一：本地开发

#### 1. 克隆项目
```bash
git clone git@192.168.0.24:xumingyu/deal-dojo.git
cd deal-dojo
```

#### 2. 创建虚拟环境
```bash
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
```

#### 3. 安装依赖
```bash
pip install -r requirements.txt
```

#### 4. 配置环境变量
```bash
cp app/.env.example app/.env
# 编辑 app/.env，填入 API Key 和 API 地址
```

环境变量说明：

| 变量 | 说明 | 示例 |
|------|------|------|
| `HOLDAI_API_KEY` | API 密钥 | `sk-xxx` |
| `HOLDAI_API_BASE` | API 地址（需包含 `/v1`） | `http://192.168.41.96:4000/v1` |
| `HOLDAI_MODEL` | 模型名称 | `GLM-4.7` |

#### 5. 启动服务

本机访问：
```bash
uvicorn app:app --reload --port 8700
# 访问 http://localhost:8700
```

局域网访问（允许其他设备访问）：
```bash
uvicorn app:app --host 0.0.0.0 --port 8700
# 访问 http://你的IP:8700
```

### 方式二：Docker 部署

#### 1. 配置环境变量
```bash
cp app/.env.example app/.env
# 编辑 app/.env，填入实际的 API Key 和 API 地址
```

#### 2. 启动服务
```bash
cd app
docker-compose up -d
```

启动后：
- **后端**：http://localhost:8700
- **前端**：http://localhost:8701（代理 API 请求到后端）

用户通过 **8701 端口** 访问前端页面。

## 项目结构

```
.
├── app.py                    # FastAPI 应用主文件
├── requirements.txt          # Python 依赖
├── templates/
│   └── index.html            # 主页面模板
├── static/
│   └── app.js                # 前端 JavaScript
├── skills/                   # 谈判技能库
├── scenarios.json            # 自定义场景存储（运行时生成）
├── app/
│   ├── .env                  # 环境变量（不提交到 Git）
│   ├── .env.example          # 环境变量示例
│   ├── docker-compose.yml    # Docker 编排配置
│   ├── backend/
│   │   └── Dockerfile        # 后端容器配置
│   └── frontend/
│       ├── Dockerfile        # 前端容器配置
│       ├── server.js         # Express 代理服务器
│       └── package.json      # Node.js 依赖
└── venv/                     # Python 虚拟环境（不提交到 Git）
```

## 使用指南

### 选择场景
1. 在首页浏览场景卡片
2. 查看场景类型（价值型/利益型）和难度（普通/困难）
3. 点击「开始谈判」进入

### 进行谈判
1. 阅读场景背景和你的目标
2. 在输入框中输入你的谈判策略
3. 观察实时 HUD 变化：
   - **交易价值**：当前谈判价格进展
   - **关系温度**：与对手的关系状态
   - **回合进度**：剩余谈判回合数

### 查看分析
- 谈判结束后自动生成 AI 分析报告
- 包含成功/失败判定、策略评估、改进建议
- 基于哈佛谈判术五大原则评分

## 困难模式场景

| 场景 | 回合数 | 挑战特点 |
|------|--------|----------|
| 二手车谈判 | 8 | 精明车商，目标价更低 |
| 薪资谈判（困难） | 6 | 上司会用各种策略压价 |
| 供应商涨价（困难） | 6 | 面临断供威胁 |
| 橙子之争（限时） | 5 | 必须快速发现利益 |
| 项目延期（困难） | 6 | CEO 明天要演示 |
| 客户投诉（困难） | 5 | KOL 正在直播维权 |
| 劳资谈判（罢工倒计时） | 8 | 48 小时后罢工生效 |
| 医疗纠纷（困难） | 6 | 家属拉横幅，记者到场 |

## API 接口

| 接口 | 方法 | 描述 |
|------|------|------|
| `/` | GET | 主页面 |
| `/api/config` | GET | 获取 API 配置信息 |
| `/api/chat` | POST | 发送谈判消息 |
| `/api/scenarios` | GET | 获取所有场景 |
| `/api/scenarios` | POST | 创建新场景 |
| `/api/scenarios/generate` | POST | AI 生成随机场景 |
| `/api/scenarios/{id}` | DELETE | 删除场景 |
| `/api/scenario/{id}` | GET | 获取单个场景详情 |
| `/api/skills` | GET | 获取谈判技能库 |
| `/api/skills/{id}` | GET | 获取单个技能详情 |
| `/api/skills/{id}/references` | GET | 获取技能参考资料 |
| `/api/state` | GET | 获取当前谈判状态 |
| `/api/reset` | POST | 重置谈判状态 |
| `/api/analyze` | POST | AI 分析谈判表现 |

## 谈判技能参考

### 哈佛经典（Getting to Yes）
- 人事分离：把人和问题分开处理
- 利益聚焦：关注背后的利益，而非表面立场
- 双赢方案：创造让双方都受益的选项
- 客观标准：用客观依据支撑你的主张
- BATNA：了解你的最佳替代方案

### 谈判力量技巧（Secrets of Power Negotiating）
- 畏缩反应：对报价表现出震惊
- 不情愿策略：表现出犹豫不决
- 高权威策略：借助更高权威拒绝
- 诱饵议题：用次要问题换取让步
- 永不首肯：不要立即接受第一个报价

## License

MIT

## 作者

徐明宇 (Mingyu Xu)
