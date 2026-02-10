"""
Deal Dojo - Real-time Negotiation Simulator
A web app to practice negotiation skills from:
- "Secrets of Power Negotiating" (Roger Dawson)
- "Getting to Yes" (Harvard)
"""

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Dict, List, Optional
import os
import json
import httpx
import re
import asyncio


def fix_truncated_json(content: str) -> str:
    """
    尝试修复被截断的 JSON 字符串。
    当 GLM 模型因为 max_tokens 限制返回不完整的 JSON 时使用。
    """
    # 移除 markdown 代码块标记
    content = re.sub(r'```json\s*', '', content)
    content = re.sub(r'```\s*$', '', content)
    content = content.strip()

    # 如果已经是有效的 JSON，直接返回
    try:
        json.loads(content)
        return content
    except json.JSONDecodeError:
        pass

    # 尝试补全被截断的 JSON
    # 计算未闭合的括号数量
    open_braces = content.count('{') - content.count('}')
    open_brackets = content.count('[') - content.count(']')

    # 检查是否在字符串中间被截断（未闭合的引号）
    # 简单方法：检查最后一个引号之后是否有未配对的引号
    in_string = False
    escape_next = False
    for char in content:
        if escape_next:
            escape_next = False
            continue
        if char == '\\':
            escape_next = True
            continue
        if char == '"':
            in_string = not in_string

    # 如果在字符串中间被截断，先闭合字符串
    if in_string:
        content += '"'

    # 添加必要的闭合括号
    content += ']' * open_brackets
    content += '}' * open_braces

    # 验证修复后的 JSON
    try:
        json.loads(content)
        print(f"[INFO] Successfully fixed truncated JSON")
        return content
    except json.JSONDecodeError as e:
        print(f"[WARNING] Failed to fix truncated JSON: {e}")
        # 返回原始内容，让前端处理错误
        return content

app = FastAPI(title="Deal Dojo", description="Real-time Negotiation Simulator")

# CORS middleware for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =============================================================================
# API CONFIGURATION (Environment Variables)
# =============================================================================

# API 配置 (当前使用阿里云 Qwen)
HOLDAI_API_KEY = os.getenv("HOLDAI_API_KEY", "sk-5df393cbce39418c9aea6ee47b416a0d")
HOLDAI_API_BASE = os.getenv("HOLDAI_API_BASE", "https://dashscope.aliyuncs.com/compatible-mode/v1")
HOLDAI_MODEL = os.getenv("HOLDAI_MODEL", "qwen3-max")

# SiliconFlow API (弃用，保留配置)
SILICONFLOW_API_KEY = os.getenv("SILICONFLOW_API_KEY", "")
SILICONFLOW_API_BASE = os.getenv("SILICONFLOW_API_BASE", "https://api.siliconflow.cn/v1")
SILICONFLOW_MODEL = os.getenv("SILICONFLOW_MODEL", "Qwen/Qwen2.5-72B-Instruct")

# OpenRouter API (弃用，保留配置)
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_API_BASE = os.getenv("OPENROUTER_API_BASE", "https://openrouter.ai/api/v1")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "google/gemini-2.0-flash-001")

# Default API provider (默认使用 holdai)
DEFAULT_API_PROVIDER = os.getenv("DEFAULT_API_PROVIDER", "holdai")

templates = Jinja2Templates(directory="templates")

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")

# =============================================================================
# SKILL ROUTING SYSTEM
# =============================================================================

SKILLS_DIR = "skills"

def load_skills_from_files():
    """Load all skill packages from skills directory (new folder structure)."""
    skills = []
    if not os.path.exists(SKILLS_DIR):
        return skills

    # 遍历每个技能文件夹
    for folder_name in os.listdir(SKILLS_DIR):
        folder_path = os.path.join(SKILLS_DIR, folder_name)

        # 跳过非文件夹和特殊文件
        if not os.path.isdir(folder_path) or folder_name.startswith('.'):
            continue

        # 查找 SKILL.md 文件
        skill_file = os.path.join(folder_path, 'SKILL.md')
        if os.path.exists(skill_file):
            with open(skill_file, 'r', encoding='utf-8') as f:
                content = f.read()
                skill = parse_skill_markdown(content, folder_name)
                if skill:
                    # 加载参考案例
                    references_path = os.path.join(folder_path, 'references')
                    if os.path.exists(references_path):
                        skill['references'] = load_skill_references(references_path)
                    skills.append(skill)

    return skills

def load_skill_references(references_path: str) -> List[Dict]:
    """Load reference case files from a skill's references folder."""
    references = []
    for filename in os.listdir(references_path):
        if filename.endswith('.md'):
            filepath = os.path.join(references_path, filename)
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
                ref_name = filename.replace('.md', '').replace('-', ' ').title()
                references.append({
                    'name': ref_name,
                    'content': content[:500] + '...' if len(content) > 500 else content
                })
    return references

def parse_skill_markdown(content: str, folder_name: str):
    """Parse skill markdown file with YAML front matter."""
    skill_data = {
        'id': folder_name,
        'name': folder_name.replace('-', ' ').title(),
        'description': '',
        'usage_scenario': '',
        'core_strategies': [],
        'execution_steps': [],
        'source': '哈佛经典谈判术'
    }

    lines = content.split('\n')
    in_frontmatter = False
    current_section = None
    current_content = []

    for i, line in enumerate(lines):
        stripped = line.strip()

        # 处理 YAML front matter
        if stripped == '---':
            if not in_frontmatter:
                in_frontmatter = True
                continue
            else:
                in_frontmatter = False
                continue

        if in_frontmatter:
            if stripped.startswith('name:'):
                skill_data['id'] = stripped.replace('name:', '').strip()
            elif stripped.startswith('description:'):
                skill_data['description'] = stripped.replace('description:', '').strip()
            continue

        # 处理 Markdown 内容
        if stripped.startswith('# '):
            # 主标题作为名称
            skill_data['name'] = stripped.lstrip('# ').strip()
        elif stripped.startswith('## 使用场景'):
            if current_section and current_content:
                set_skill_section(skill_data, current_section, current_content)
            current_section = 'usage_scenario'
            current_content = []
        elif stripped.startswith('## 核心策略') or stripped.startswith('## 核心原理'):
            if current_section and current_content:
                set_skill_section(skill_data, current_section, current_content)
            current_section = 'core_strategies'
            current_content = []
        elif stripped.startswith('## 执行步骤'):
            if current_section and current_content:
                set_skill_section(skill_data, current_section, current_content)
            current_section = 'execution_steps'
            current_content = []
        elif stripped.startswith('## '):
            if current_section and current_content:
                set_skill_section(skill_data, current_section, current_content)
            current_section = 'other'
            current_content = []
        elif current_section:
            if stripped.startswith('- '):
                current_content.append(stripped[2:])
            elif stripped and not stripped.startswith('#'):
                current_content.append(stripped)

    # 处理最后一个部分
    if current_section and current_content:
        set_skill_section(skill_data, current_section, current_content)

    return skill_data

def set_skill_section(skill_data: dict, section: str, content: list):
    """Set skill section content."""
    if section == 'usage_scenario':
        skill_data['usage_scenario'] = '\n'.join(content[:5])  # 前5条使用场景
    elif section == 'core_strategies':
        skill_data['core_strategies'] = content[:10]  # 前10条核心策略
    elif section == 'execution_steps':
        skill_data['execution_steps'] = content[:10]  # 前10条执行步骤

ALL_SKILLS = load_skills_from_files()

# =============================================================================
# SCENARIO MANAGEMENT
# =============================================================================

SCENARIOS_FILE = "scenarios.json"

def load_scenarios():
    """Load scenarios from JSON file."""
    default_scenarios = {
        # ==================== 价值型谈判场景 ====================
        "car_deal": {
            "id": "car_deal",
            "name": "二手车谈判",
            "description": "与车商谈判购买一辆2018年本田思域",
            "opponent_name": "王经理（车商）",
            "opponent_role": "你是二手车经销商王经理，一个经验丰富、非常精明的谈判者。你性格强硬，擅长使用各种谈判策略，包括锚定效应、假装离开、情感施压等。你的底线是4500元，低于这个价格你宁愿不卖。你要反复强调这辆车的优点和市场稀缺性。",
            "starting_price": 5000,
            "target_price": 4300,
            "batna": 5500,
            "context": "你正在购买一辆2018年的本田思域，里程数8.5万公里。对方要价5,000元。你已经看过其他几辆类似的车，最便宜的要价5,500元。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以4300元或更低的价格购买这辆车",
            "success_criteria": "成交价格低于或等于目标价格",
            "max_rounds": 8,
            "difficulty": "hard"
        },
        "salary": {
            "id": "salary",
            "name": "薪资谈判（困难）",
            "description": "与精明的上司谈判年度薪资调整",
            "opponent_name": "李经理（你的上司）",
            "opponent_role": "你是李经理，一位非常精明的公司管理者。你深谙谈判之道，会用各种方式压低涨薪幅度：强调公司困难、暗示其他人没涨、转移话题到非金钱福利等。今年部门预算确实紧张，你最多只能给到112000元，而且你会尽量往下压。",
            "starting_price": 100000,
            "target_price": 118000,
            "batna": 105000,
            "context": "你在公司工作了2年，目前年薪是100,000元。你的业绩在团队中名列前茅，最近还成功完成了一个重要项目。市场上类似职位的薪资约为115,000-130,000元。但公司今年经济形势不太好，已经有裁员传闻。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "争取年薪涨到118,000元",
            "success_criteria": "获得的涨幅达到或超过目标",
            "max_rounds": 6,
            "difficulty": "hard"
        },
        "supplier_negotiation": {
            "id": "supplier_negotiation",
            "name": "供应商涨价谈判（困难）",
            "description": "应对强势供应商的涨价最后通牒，运用BATNA策略",
            "opponent_name": "张总（供应商老板）",
            "opponent_role": "你是张总，一家零部件供应商的老板。原材料成本大幅上涨，你没有退路，必须涨价至少20%才能不亏本。你知道对方短期内换不了供应商，所以态度很强硬。你会使用'断供威胁'、'成本透明化'等策略施压。你的底线是120元，低于这个真的会亏。",
            "starting_price": 100,
            "target_price": 108,
            "batna": 115,
            "context": "你是一家制造企业的采购经理。合作了5年的核心供应商突然通知要涨价30%（从100元涨到130元），否则下周断供。你已经联系了其他两家供应商，报价分别是115元和120元，但需要3个月才能切换。这期间如果断供，生产线将停工，损失巨大。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "将涨价幅度控制在8%以内（不超过108元）",
            "success_criteria": "达成的价格不超过108元，同时维持供应关系",
            "max_rounds": 6,
            "difficulty": "hard"
        },
        "rent_negotiation": {
            "id": "rent_negotiation",
            "name": "租房谈判",
            "description": "与房东谈判续租价格",
            "opponent_name": "刘阿姨（房东）",
            "opponent_role": "你是刘阿姨，这套房子是你的投资房产。你希望租金能跟上市场行情，但也不想频繁换租客。这个租客住了两年，一直按时交租，你对他印象不错。",
            "starting_price": 4500,
            "target_price": 4000,
            "batna": 4300,
            "context": "你在这套两居室住了两年，房东通知续租要从3800元涨到4500元。附近类似房源租金在4000-4500元之间。搬家成本约3000元，还要重新适应新环境。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "将续租价格控制在4000元以内",
            "success_criteria": "达成的租金不超过4000元/月",
            "max_rounds": 15
        },

        # ==================== 利益型谈判场景（哈佛经典） ====================
        "orange_dispute": {
            "id": "orange_dispute",
            "name": "橙子之争（限时挑战）",
            "description": "经典的利益vs立场案例：两人都想要同一个橙子，妈妈5分钟后就回来了！",
            "opponent_name": "姐姐",
            "opponent_role": "你是姐姐，你急需这个橙子的皮来做一个蛋糕，这是妈妈生日的惊喜。你不知道妹妹为什么也想要这个橙子，你以为她只是嘴馋想吃。你很着急，因为妈妈马上就回来了，你没时间慢慢解释。一开始你不会主动说你只需要皮，除非妹妹问你具体的问题。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "厨房里只剩最后一个橙子了。你想用它榨橙汁喝（你只需要果肉），但姐姐说她也需要这个橙子。妈妈5分钟后就到家了，你们必须在她回来前解决这个问题！提示：试着了解对方真正需要什么。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "获得你真正需要的东西（橙汁/果肉），同时维护姐妹关系",
            "success_criteria": "发现双方的真正利益并找到双赢方案",
            "max_rounds": 5,
            "difficulty": "hard"
        },
        "library_window": {
            "id": "library_window",
            "name": "图书馆窗户之争（哈佛经典）",
            "description": "经典的探索替代方案案例：开窗还是关窗？",
            "opponent_name": "老张（图书馆常客）",
            "opponent_role": "你是老张，一位退休教师。你怕冷，关节不好，窗户开着你会很不舒服。但你也是个讲道理的人，只要能解决你怕冷的问题，你愿意配合。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你在图书馆自习，感觉空气很闷，想打开窗户透透气。但坐在窗边的老张坚决反对，说开窗他会着凉。你们开始争论这扇窗户到底应该开还是关。提示：想想除了这扇窗户还有什么选择？",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "获得新鲜空气，同时不影响老张",
            "success_criteria": "找到让双方都满意的替代方案",
            "max_rounds": 10
        },
        "project_deadline": {
            "id": "project_deadline",
            "name": "项目延期谈判（困难）",
            "description": "客户CEO明天要演示，但你的团队需要更多时间",
            "opponent_name": "王总监（客户方负责人）",
            "opponent_role": "你是王总监，负责这个项目的客户方。CEO明天要向董事会演示这个系统，这是你拍胸脯保证过的。如果延期，你的位置可能不保。你非常焦虑和愤怒，会用各种方式施压：威胁取消合同、要求赔偿、质疑对方的专业能力。但内心深处，你也知道有bug的产品演示会更糟。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你是项目经理，距离交付还有一天，但团队发现了严重的安全漏洞，需要至少一周时间修复。客户王总监非常愤怒，因为他们CEO明天要向董事会演示这个系统。他威胁如果不能按时交付就取消合同并索赔。你知道带着漏洞上线风险更大。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "争取到修复漏洞的时间，同时保住合同和客户关系",
            "success_criteria": "找到既能保证安全又能照顾客户面子的解决方案",
            "max_rounds": 6,
            "difficulty": "hard"
        },
        "neighbor_noise": {
            "id": "neighbor_noise",
            "name": "邻里噪音纠纷（哈佛经典）",
            "description": "邻居深夜练琴影响休息，如何在解决问题的同时维护关系？",
            "opponent_name": "小李（楼上邻居）",
            "opponent_role": "你是小李，一位音乐学院的钢琴专业学生。你必须每天练琴4小时以上才能跟上进度，白天要上课，只能晚上练。你知道可能会影响邻居，但也很无奈，换不起隔音好的房子。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你住在一栋老式公寓楼，楼上的邻居小李每天晚上9点到11点练钢琴，严重影响你的休息。你第二天要早起上班，长期睡眠不足让你很痛苦。你不想撕破脸，毕竟还要做邻居。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "解决噪音问题，保证自己的休息，同时维护邻里关系",
            "success_criteria": "找到双方都能接受的解决方案，不伤和气",
            "max_rounds": 12
        },
        "inheritance_dispute": {
            "id": "inheritance_dispute",
            "name": "遗产分配谈判（哈佛经典）",
            "description": "兄弟姐妹分配父母遗留的房产，涉及情感和利益",
            "opponent_name": "大哥",
            "opponent_role": "你是大哥，父母生前主要是你在照顾。你觉得自己付出最多，应该多分一些。但你也爱护弟弟妹妹，不想因为钱伤了感情。老房子对你有很深的感情，你希望能保留它。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "父母去世后留下一套价值300万的老房子和50万存款。你们兄妹三人需要协商如何分配。大哥认为他照顾父母最多应该多分，你觉得应该平分。二姐在国外，委托你代表她的利益（她需要现金不需要房子）。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "达成公平合理的分配方案，维护家庭和睦",
            "success_criteria": "找到照顾各方利益和情感的分配方案",
            "max_rounds": 20
        },
        "team_conflict": {
            "id": "team_conflict",
            "name": "团队资源争夺（哈佛经典）",
            "description": "两个项目组争夺同一位核心工程师",
            "opponent_name": "陈经理（B项目负责人）",
            "opponent_role": "你是陈经理，B项目的负责人。你的项目是公司战略级项目，CEO亲自关注。小王是唯一熟悉核心系统的工程师，没有他你的项目很难按时完成。但你也理解A项目的难处。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你是A项目的负责人，项目进入关键期，急需核心工程师小王全职支持。但B项目的陈经理也坚持要小王，说他们的项目是CEO亲自督办的。小王不可能同时全力支持两个项目。老板让你们自己协商解决。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "获得小王足够的支持时间，保证A项目顺利推进",
            "success_criteria": "找到合理的资源分配方案，双方项目都能推进",
            "max_rounds": 15
        },

        # ==================== 更多哈佛经典案例 ====================
        "camp_david": {
            "id": "camp_david",
            "name": "戴维营式谈判（哈佛经典）",
            "description": "模拟经典的领土争端谈判，学习如何在看似不可调和的立场中找到共同利益",
            "opponent_name": "对方代表",
            "opponent_role": "你代表邻国，你们对这块边境土地有历史主权诉求。这块地对你们有重要的战略和情感意义。但你也不想战争，希望通过谈判解决。你可以接受一些创造性的安排，只要能保全面子和核心利益。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你代表本国与邻国谈判一块争议边境地区的归属问题。这块地区对双方都有重要意义：你方需要这里的水资源和农业用地，对方则看重这里的战略位置和历史情感。双方都声称拥有主权，陷入僵局。提示：试着分离'主权'和'实际利益'。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "保障本国对水资源和农业用地的使用权",
            "success_criteria": "找到既能满足双方核心利益又能让双方都能接受的创造性方案",
            "max_rounds": 20
        },
        "divorce_custody": {
            "id": "divorce_custody",
            "name": "离婚抚养权谈判（哈佛经典）",
            "description": "高情绪冲突下的谈判，学习控制情绪、聚焦孩子利益",
            "opponent_name": "前配偶",
            "opponent_role": "你是孩子的另一方家长。离婚让你很受伤，但你深爱孩子。你担心失去孩子，也担心对方会说你的坏话影响孩子。你的工作时间比较灵活，但收入不如对方高。你希望能多陪伴孩子。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你和配偶正在协商离婚后8岁孩子的抚养安排。你们都深爱孩子，但关系已经破裂。你工作稳定收入较高但经常加班，对方时间灵活但收入较低。孩子目前跟你住，在附近上学，有稳定的朋友圈。你们需要商定抚养权、探视安排和抚养费。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "达成对孩子最有利的抚养安排，同时保护自己的亲子关系",
            "success_criteria": "以孩子利益为中心，找到双方都能接受的抚养方案",
            "max_rounds": 18
        },
        "merger_negotiation": {
            "id": "merger_negotiation",
            "name": "公司并购谈判（哈佛经典）",
            "description": "多议题谈判，学习扩大谈判蛋糕、创造额外价值",
            "opponent_name": "林总（被收购方CEO）",
            "opponent_role": "你是被收购公司的创始人兼CEO。公司是你一手创建的，员工都是跟你多年的伙伴。你愿意被收购，但希望保护员工利益、保留公司文化、让核心团队继续发挥作用。价格不是你最关心的，但也不能太低。",
            "starting_price": 50000000,
            "target_price": 45000000,
            "batna": 55000000,
            "context": "你代表一家大公司谈判收购一家创新型小公司。对方公司有独特的技术和优秀的团队，但财务状况一般。你的预算是5000万，目标是4500万成交。但这笔交易的价值不仅在于价格，还包括：核心团队是否留任、技术整合是否顺利、品牌是否保留等。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以合理价格完成收购，同时确保核心团队留任和技术顺利整合",
            "success_criteria": "价格不超过预算，且就团队留任、整合方案等关键议题达成共识",
            "max_rounds": 20
        },
        "labor_union": {
            "id": "labor_union",
            "name": "劳资谈判（罢工倒计时）",
            "description": "工人们已经投票通过了罢工决议，48小时后生效",
            "opponent_name": "工会主席老周",
            "opponent_role": "你是工会主席，代表500名工人的利益。工人们已经投票通过罢工决议，48小时后生效。你其实不想罢工（损失太大），但工人们的怒火你也压不住。你需要带回一个体面的结果，否则无法向工人交代。你的底线是至少涨8%，外加一些福利改善。",
            "starting_price": 5000,
            "target_price": 5400,
            "batna": 5250,
            "context": "你是工厂的人力资源总监。工人们已经投票通过罢工决议，48小时后生效。工会要求涨薪20%（从5000涨到6000），你的预算最多只能涨8%。罢工一天损失50万，而且可能流失大客户订单。你必须在有限的时间内达成协议。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "将涨薪幅度控制在8%以内（不超过5400元），同时避免罢工",
            "success_criteria": "达成协议阻止罢工，同时将成本控制在预算内",
            "max_rounds": 8,
            "difficulty": "hard"
        },
        "startup_investment": {
            "id": "startup_investment",
            "name": "创业融资谈判",
            "description": "与投资人谈判融资条款，平衡估值、控制权和资源支持",
            "opponent_name": "赵总（投资人）",
            "opponent_role": "你是一位经验丰富的风险投资人。你看好这个项目的潜力，但也见过太多失败的创业公司。你希望以合理的估值投资，同时要一定的董事会席位和保护条款。你能提供的不只是钱，还有行业资源和经验。",
            "starting_price": 10000000,
            "target_price": 8000000,
            "batna": 6000000,
            "context": "你是一家AI创业公司的创始人，正在进行A轮融资。投资人赵总愿意投资1000万，但希望占股25%（估值4000万），你希望只出让15%（估值6700万）。除了估值，还需要谈：董事会席位、员工期权池、反稀释条款、领投权等。你需要钱，但也不想失去太多控制权。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以不低于5000万的估值完成融资，保留创始团队的控制权",
            "success_criteria": "获得所需资金，估值合理，核心控制权得到保护",
            "max_rounds": 18
        },
        "medical_dispute": {
            "id": "medical_dispute",
            "name": "医疗纠纷调解（困难）",
            "description": "家属已经在医院大厅拉横幅，记者也来了",
            "opponent_name": "患者家属王先生",
            "opponent_role": "你是患者的儿子。母亲手术后出现严重并发症，至今昏迷不醒。你已经在医院大厅拉起了横幅'还我母亲公道'，有几个亲戚在帮你。你情绪非常激动，会大声说话甚至哭泣。你想要医院承认错误、赔偿损失、处分相关医生。除非看到诚意，否则你会一直闹下去。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你是医院的医务科主任。一位老年患者手术后出现严重并发症，家属在大厅拉横幅，本地电视台记者也来了。围观群众越来越多，舆论对医院很不利。医学上这确实是已知风险，术前签了知情同意书，但在镜头前解释这些很难让人接受。你需要尽快平息事态。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "让家属撤掉横幅、平息事态，同时保护医院名誉",
            "success_criteria": "在不承认医疗事故的前提下，让家属停止闹事，达成初步和解意向",
            "max_rounds": 6,
            "difficulty": "hard"
        },
        "international_trade": {
            "id": "international_trade",
            "name": "国际贸易谈判",
            "description": "跨文化商务谈判，处理价格、付款方式、交付条款等多个议题",
            "opponent_name": "Mr. Johnson（美国采购商）",
            "opponent_role": "你是美国一家大型零售商的采购总监。你需要找到可靠的中国供应商，价格要有竞争力，质量要稳定。你有其他供应商选择，但这家的产品设计最符合你的需求。你习惯直接沟通，不喜欢绕弯子。",
            "starting_price": 50,
            "target_price": 55,
            "batna": 52,
            "context": "你是一家中国制造企业的外贸经理，正在与美国客户谈判一笔大订单（10万件产品）。对方报价50美元/件，你的成本是45美元，目标利润率20%（即55美元）。除了价格，还需要谈：付款方式（你想要信用证，对方想要账期）、交货期、质量标准、售后服务等。",
            "currency": "$",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以不低于52美元的单价成交，同时获得有利的付款条件",
            "success_criteria": "达成价格和付款方式都可接受的订单合同",
            "max_rounds": 15
        },
        "parking_dispute": {
            "id": "parking_dispute",
            "name": "小区停车位之争",
            "description": "日常生活中的邻里冲突，练习情绪控制和利益探索",
            "opponent_name": "楼上邻居老孙",
            "opponent_role": "你是老孙，在这个小区住了15年。这个停车位虽然不是你买的，但你一直停在这里，已经成了习惯。你觉得新搬来的人不应该抢老住户的位置。你脾气有点急，但也不是不讲道理的人。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你刚搬进这个小区，购买了一个地面停车位。但每次回来都发现楼上老孙的车停在你的位置。你找过他几次，他态度强硬，说这个位置他停了很多年。物业说只能协调，不能强制。你不想把关系搞僵，但也不能一直没地方停车。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "解决停车位被占的问题，同时维护邻里关系",
            "success_criteria": "找到双方都能接受的停车安排，不伤和气",
            "max_rounds": 10
        },
        "service_complaint": {
            "id": "service_complaint",
            "name": "客户投诉处理（困难）",
            "description": "面对一位有10万粉丝的KOL投诉，她已经开始直播了！",
            "opponent_name": "网红张女士（@数码测评小张）",
            "opponent_role": "你是张女士，一位有10万粉丝的数码测评博主。花了8000元买的新手机用了一周就出问题，检测说进水不保修，但你100%确定没有进水。你正在直播这次维权过程，有几千人在看。你非常愤怒，措辞激烈，除非得到满意的解决方案，否则会持续曝光这件事。你会不断提到'大家都看到了'、'截图保存证据'。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "你是某手机品牌客服中心的主管。一位有10万粉丝的数码博主正在直播投诉过程，声称新手机进水检测是误判。检测报告确实显示进水，按规定不保修。但她的直播间已经有几千人在看，弹幕都在骂你们品牌。你需要在镜头前处理这个危机。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "化解公关危机，找到对品牌伤害最小的解决方案",
            "success_criteria": "在不完全违反公司政策的前提下，让博主停止负面直播",
            "max_rounds": 5,
            "difficulty": "hard"
        },
        "freelance_rate": {
            "id": "freelance_rate",
            "name": "自由职业者报价谈判",
            "description": "个人服务定价谈判，学习价值展示和价格锚定",
            "opponent_name": "甲方项目经理小刘",
            "opponent_role": "你是小刘，某互联网公司的项目经理。你需要找一个靠谱的设计师完成公司官网改版。预算有限，老板给的上限是3万。你之前找过几个设计师，要价都太高。你希望找到性价比高的合作伙伴。",
            "starting_price": 25000,
            "target_price": 35000,
            "batna": 30000,
            "context": "你是一名自由UI设计师，一家公司找你做官网改版项目。对方开价2.5万，你期望3.5万。这个项目预计需要3周全职投入。你手上还有另一个可能的项目，报价3万但不太确定能不能拿下。除了钱，你也关心：项目周期是否合理、是否有额外修改次数限制、能否作为作品集展示等。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以不低于3万的价格接下项目，并获得合理的工作条件",
            "success_criteria": "达成满意的报酬，同时约定清晰的工作范围和条件",
            "max_rounds": 12
        }
    }

    if os.path.exists(SCENARIOS_FILE):
        try:
            with open(SCENARIOS_FILE, 'r', encoding='utf-8') as f:
                custom_scenarios = json.load(f)
                for scenario_id, scenario_data in custom_scenarios.items():
                    default_scenarios[scenario_id] = scenario_data
        except Exception as e:
            print(f"Error loading scenarios: {e}")

    return default_scenarios

def save_scenarios(scenarios: dict):
    """Save scenarios to JSON file."""
    custom_scenarios = {
        k: v for k, v in scenarios.items()
        if not v.get('is_default', False)
    }

    with open(SCENARIOS_FILE, 'w', encoding='utf-8') as f:
        json.dump(custom_scenarios, f, ensure_ascii=False, indent=2)

ALL_SCENARIOS = load_scenarios()

# =============================================================================
# SESSION STATE
# =============================================================================

sessions: Dict[str, Dict] = {}

def get_session(session_id: str) -> Dict:
    """Get or create a session."""
    if session_id not in sessions:
        default_scenario = list(ALL_SCENARIOS.values())[0]

        sessions[session_id] = {
            "current_price": default_scenario.get("starting_price", 0),
            "relationship_score": 50,
            "scenario": default_scenario["id"],
            "messages": [],
            "turn_count": 0,
            "max_rounds": default_scenario.get("max_rounds", 20),
            "opponent_active_skill": None,
            "negotiation_status": "ongoing",  # ongoing, success, failed, timeout
            "status_reason": ""
        }

    return sessions[session_id]

def reset_session(session_id: str, scenario_id: str = "car_deal") -> Dict:
    """Reset a session with specified scenario."""
    scenario = ALL_SCENARIOS.get(scenario_id, list(ALL_SCENARIOS.values())[0])

    session = {
            "current_price": scenario.get("starting_price", 0),
            "relationship_score": 50,
            "scenario": scenario_id,
            "messages": [],
            "turn_count": 0,
            "max_rounds": scenario.get("max_rounds", 20),
            "opponent_active_skill": None,
            "negotiation_status": "ongoing",
            "status_reason": ""
        }

    sessions[session_id] = session
    return session

# =============================================================================
# PYDANTIC MODELS
# =============================================================================

class CreateScenarioRequest(BaseModel):
    name: str
    description: str
    opponent_name: str
    opponent_role: str
    context: str
    # 价值型谈判字段（可选）
    starting_price: int = 0
    target_price: int = 0
    batna: int = 0
    currency: str = "¥"
    # 非价值型谈判字段
    goal_description: str = ""  # 目标描述
    success_criteria: str = ""  # 成功标准
    max_rounds: int = 20  # 最大回合数
    scenario_type: str = "value"  # value（价值型）或 non_value（非价值型）

class AnalyzeNegotiationRequest(BaseModel):
    scenario_id: str
    messages: List[Dict]


class GenerateScenarioRequest(BaseModel):
    """AI 随机生成场景请求"""
    theme: str = ""  # 可选主题，如"商业"、"家庭"、"职场"等


class ChatRequest(BaseModel):
    """Chat request for AI proxy"""
    messages: List[Dict]
    model: Optional[str] = None
    provider: Optional[str] = None  # "siliconflow" or "openrouter"
    temperature: float = 0.7
    max_tokens: int = 32000


# =============================================================================
# API ROUTES
# =============================================================================

@app.get("/api/config")
async def get_api_config():
    """Return API configuration for frontend."""
    return {
        "holdai": {
            "available": bool(HOLDAI_API_KEY),
            "base_url": HOLDAI_API_BASE,
            "default_model": HOLDAI_MODEL,
        },
        "default_provider": DEFAULT_API_PROVIDER,
    }


@app.post("/api/chat")
async def chat_proxy(req: ChatRequest):
    """Proxy chat requests to AI providers (统一使用 HoldAI)."""
    # 统一使用 HoldAI，忽略前端传来的 provider 参数
    if not HOLDAI_API_KEY:
        return JSONResponse(
            status_code=400,
            content={"error": "HoldAI API key not configured"}
        )

    api_key = HOLDAI_API_KEY
    base_url = HOLDAI_API_BASE
    model = req.model or HOLDAI_MODEL

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": model,
        "messages": req.messages,
        "temperature": req.temperature,
        "max_tokens": req.max_tokens,
    }

    try:
        async with httpx.AsyncClient(timeout=180.0, trust_env=False) as client:
            response = await client.post(
                f"{base_url}/chat/completions",
                headers=headers,
                json=payload
            )
            response.raise_for_status()
            result = response.json()

            # 处理思维链模型的 reasoning_content 和 <think> 标签
            if result.get("choices") and len(result["choices"]) > 0:
                message = result["choices"][0].get("message", {})
                content = message.get("content", "")
                reasoning_content = message.get("reasoning_content", "")
                finish_reason = result["choices"][0].get("finish_reason", "")

                if reasoning_content:
                    print(f"[INFO] Model returned reasoning_content ({len(reasoning_content)} chars)")

                # 如果 content 完全为空且有 reasoning_content，记录警告
                if not content and reasoning_content:
                    print(f"[WARNING] content is empty but reasoning_content exists, content may be missing")

                # 清理 Qwen3 等模型在 content 中内嵌的 <think>...</think> 标签
                if content:
                    content = re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
                    result["choices"][0]["message"]["content"] = content

                # 如果响应被截断 (finish_reason: "length")，尝试修复不完整的 JSON
                if finish_reason == "length" and content:
                    print(f"[WARNING] Response truncated (finish_reason: length)")
                    content = fix_truncated_json(content)
                    result["choices"][0]["message"]["content"] = content

            return result
    except httpx.HTTPStatusError as e:
        return JSONResponse(
            status_code=e.response.status_code,
            content={"error": f"API error: {e.response.text}"}
        )
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": f"Request failed: {str(e)}"}
        )

@app.post("/api/chat/stream")
async def chat_proxy_stream(req: ChatRequest):
    """Proxy chat requests to AI providers with SSE streaming."""
    if not HOLDAI_API_KEY:
        return JSONResponse(
            status_code=400,
            content={"error": "HoldAI API key not configured"}
        )

    api_key = HOLDAI_API_KEY
    base_url = HOLDAI_API_BASE
    model = req.model or HOLDAI_MODEL

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": model,
        "messages": req.messages,
        "temperature": req.temperature,
        "max_tokens": req.max_tokens,
        "stream": True,
    }

    async def event_generator():
        in_think_tag = False  # 追踪是否在 <think> 标签内
        think_buffer = ""     # 缓冲区，用于检测跨chunk的标签

        try:
            async with httpx.AsyncClient(timeout=180.0, trust_env=False) as client:
                async with client.stream(
                    "POST",
                    f"{base_url}/chat/completions",
                    headers=headers,
                    json=payload,
                ) as response:
                    response.raise_for_status()
                    async for line in response.aiter_lines():
                        if line.startswith("data: "):
                            data_str = line[6:]
                            if data_str.strip() == "[DONE]":
                                yield f"data: [DONE]\n\n"
                                break
                            try:
                                chunk = json.loads(data_str)
                                delta = chunk.get("choices", [{}])[0].get("delta", {})
                                content = delta.get("content", "")
                                reasoning = delta.get("reasoning_content", "")

                                # 处理 Qwen3 等模型在 content 中内嵌 <think>...</think> 的情况
                                if content:
                                    think_buffer += content
                                    # 处理 <think> 开始标签
                                    if not in_think_tag and "<think>" in think_buffer:
                                        before = think_buffer[:think_buffer.index("<think>")]
                                        in_think_tag = True
                                        think_buffer = think_buffer[think_buffer.index("<think>"):]
                                        if before.strip():
                                            yield f"data: {json.dumps({'content': before}, ensure_ascii=False)}\n\n"
                                    # 处理 </think> 结束标签
                                    if in_think_tag and "</think>" in think_buffer:
                                        after = think_buffer[think_buffer.index("</think>") + len("</think>"):]
                                        in_think_tag = False
                                        think_buffer = ""
                                        if after.strip():
                                            yield f"data: {json.dumps({'content': after}, ensure_ascii=False)}\n\n"
                                    elif not in_think_tag:
                                        # 不在 think 标签内，正常输出
                                        yield f"data: {json.dumps({'content': think_buffer}, ensure_ascii=False)}\n\n"
                                        think_buffer = ""
                                    else:
                                        # 在 think 标签内，作为推理内容发送
                                        yield f"data: {json.dumps({'reasoning': think_buffer}, ensure_ascii=False)}\n\n"
                                        think_buffer = ""
                                elif reasoning:
                                    yield f"data: {json.dumps({'reasoning': reasoning}, ensure_ascii=False)}\n\n"
                            except json.JSONDecodeError:
                                continue
        except httpx.HTTPStatusError as e:
            error_msg = f"API error: {e.response.status_code}"
            yield f"data: {json.dumps({'error': error_msg}, ensure_ascii=False)}\n\n"
        except Exception as e:
            error_msg = f"Request failed: {str(e)}"
            yield f"data: {json.dumps({'error': error_msg}, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        }
    )


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    """Serve the main application page."""
    return templates.TemplateResponse("index.html", {"request": request})


@app.get("/api/scenarios")
async def get_scenarios():
    """Return all available scenarios."""
    return ALL_SCENARIOS


@app.post("/api/scenarios")
async def create_scenario(req: CreateScenarioRequest):
    """Create a new custom scenario."""
    import uuid

    scenario_id = f"custom_{uuid.uuid4().hex[:8]}"

    new_scenario = {
        "id": scenario_id,
        "name": req.name,
        "description": req.description,
        "opponent_name": req.opponent_name,
        "opponent_role": req.opponent_role,
        "context": req.context,
        "currency": req.currency,
        "is_default": False,
        # 价值型谈判字段
        "starting_price": req.starting_price,
        "target_price": req.target_price,
        "batna": req.batna,
        # 非价值型谈判字段
        "goal_description": req.goal_description,
        "success_criteria": req.success_criteria,
        "max_rounds": req.max_rounds,
        "scenario_type": req.scenario_type
    }

    ALL_SCENARIOS[scenario_id] = new_scenario
    save_scenarios(ALL_SCENARIOS)

    return new_scenario


# 哈佛谈判术经典案例库（用于AI生成场景）
HARVARD_NEGOTIATION_CASES = [
    {
        "name": "橙子争夺战",
        "context": "两姐妹争夺一个橙子，最终发现一个需要橙汁，一个需要橙皮做蛋糕。",
        "lesson": "关注利益而非立场",
        "type": "non_value"
    },
    {
        "name": "戴维营协议",
        "context": "以色列和埃及关于西奈半岛的谈判，埃及要主权，以色列要安全。",
        "lesson": "创造性选项可以满足双方核心利益",
        "type": "non_value"
    },
    {
        "name": "图书馆窗户",
        "context": "两人争论是否开窗，一个怕冷一个要新鲜空气，最终打开隔壁房间的窗户。",
        "lesson": "探索替代方案",
        "type": "non_value"
    },
    {
        "name": "劳资纠纷",
        "context": "工会要求涨薪20%，管理层只愿意给5%，双方陷入僵局。",
        "lesson": "使用客观标准",
        "type": "value"
    },
    {
        "name": "房产继承",
        "context": "兄弟姐妹争夺父母遗留的房产，各有不同的情感和经济需求。",
        "lesson": "分离人与问题",
        "type": "non_value"
    },
    {
        "name": "跨国并购",
        "context": "两家公司谈判并购，涉及估值、员工安置、品牌保留等多重利益。",
        "lesson": "扩大谈判议题",
        "type": "value"
    },
    {
        "name": "邻里噪音",
        "context": "邻居深夜弹琴影响休息，双方关系紧张。",
        "lesson": "维护关系的同时解决问题",
        "type": "non_value"
    },
    {
        "name": "供应商谈判",
        "context": "长期合作的供应商要求涨价30%，否则断供。",
        "lesson": "BATNA的运用",
        "type": "value"
    },
    {
        "name": "项目延期",
        "context": "客户要求项目按期交付，但团队需要额外两周时间。",
        "lesson": "共同制定解决方案",
        "type": "non_value"
    },
    {
        "name": "离婚协议",
        "context": "夫妻协商孩子抚养权和财产分割，情绪激动。",
        "lesson": "控制情绪，聚焦利益",
        "type": "non_value"
    }
]


@app.post("/api/scenarios/generate")
async def generate_random_scenario(req: GenerateScenarioRequest = None):
    """基于哈佛谈判术案例随机生成一个场景（需要前端调用AI完成）"""
    import random

    # 随机选择一个案例作为基础
    base_case = random.choice(HARVARD_NEGOTIATION_CASES)

    # 返回案例信息，让前端调用AI来生成完整场景
    return {
        "base_case": base_case,
        "prompt_template": f"""请基于以下哈佛谈判术经典案例，生成一个具体的谈判场景：

案例名称：{base_case['name']}
案例背景：{base_case['context']}
核心教训：{base_case['lesson']}
场景类型：{'价值型谈判' if base_case['type'] == 'value' else '非价值型谈判'}

请生成以下JSON格式的场景信息：
{{
    "name": "场景名称（具体化）",
    "description": "场景简介（1-2句话）",
    "opponent_name": "对手名称和角色",
    "opponent_role": "对手的性格、背景和谈判风格描述（100字左右）",
    "context": "详细的场景背景（包括你的角色、当前处境、谈判目标）",
    "goal_description": "你的谈判目标描述",
    "success_criteria": "判断谈判成功的标准",
    "scenario_type": "{base_case['type']}",
    "max_rounds": 20,
    "starting_price": {"0 如果是非价值型" if base_case['type'] != 'value' else "起始价格数字"},
    "target_price": {"0 如果是非价值型" if base_case['type'] != 'value' else "目标价格数字"},
    "batna": {"0 如果是非价值型" if base_case['type'] != 'value' else "BATNA数字"},
    "currency": "¥"
}}

请返回纯JSON，不要有其他文字。"""
    }


@app.delete("/api/scenarios/{scenario_id}")
async def delete_scenario(scenario_id: str):
    """Delete a custom scenario."""
    scenario = ALL_SCENARIOS.get(scenario_id)
    if scenario and not scenario.get("is_default", True):
        del ALL_SCENARIOS[scenario_id]
        save_scenarios(ALL_SCENARIOS)
        return {"success": True}
    return {"success": False, "error": "Cannot delete default scenarios"}


@app.get("/api/scenario/{scenario_id}")
async def get_scenario(scenario_id: str):
    """Return a specific scenario."""
    if scenario_id not in ALL_SCENARIOS:
        return {"error": "Scenario not found"}, 404
    return ALL_SCENARIOS[scenario_id]


@app.get("/api/skills")
async def get_skills():
    """Return all available negotiation skills."""
    return {"skills": ALL_SKILLS}


@app.get("/api/skills/{skill_id}")
async def get_skill(skill_id: str):
    """Return a specific skill by ID."""
    for skill in ALL_SKILLS:
        if skill['id'] == skill_id:
            # 返回完整的技能信息，包括参考案例
            skill_path = os.path.join(SKILLS_DIR, skill_id, 'SKILL.md')
            if os.path.exists(skill_path):
                with open(skill_path, 'r', encoding='utf-8') as f:
                    skill['full_content'] = f.read()
            return skill
    return JSONResponse(status_code=404, content={"error": "Skill not found"})


@app.get("/api/skills/{skill_id}/references")
async def get_skill_references(skill_id: str):
    """Return reference cases for a specific skill."""
    references_path = os.path.join(SKILLS_DIR, skill_id, 'references')
    if not os.path.exists(references_path):
        return {"references": []}

    references = []
    for filename in os.listdir(references_path):
        if filename.endswith('.md'):
            filepath = os.path.join(references_path, filename)
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
                ref_name = filename.replace('.md', '').replace('-', ' ').title()
                references.append({
                    'id': filename.replace('.md', ''),
                    'name': ref_name,
                    'content': content
                })
    return {"references": references}


@app.get("/api/state")
async def get_state():
    """Get the current negotiation state."""
    session = get_session("default")
    return {
        "current_price": session["current_price"],
        "relationship_score": session["relationship_score"],
        "scenario": session["scenario"],
        "messages": session["messages"],
        "turn_count": session["turn_count"],
        "max_rounds": session.get("max_rounds", 20),
        "opponent_active_skill": session.get("opponent_active_skill"),
        "negotiation_status": session.get("negotiation_status", "ongoing"),
        "status_reason": session.get("status_reason", "")
    }


@app.post("/api/reset")
async def reset_negotiation(scenario: str = "car_deal"):
    """Reset a negotiation with a new scenario."""
    session = reset_session("default", scenario)
    return {
        "current_price": session["current_price"],
        "relationship_score": session["relationship_score"],
        "scenario": session["scenario"],
        "messages": [],
        "turn_count": session["turn_count"],
        "max_rounds": session["max_rounds"],
        "opponent_active_skill": session["opponent_active_skill"],
        "negotiation_status": session["negotiation_status"],
        "status_reason": session["status_reason"]
    }


@app.post("/api/analyze")
async def analyze_negotiation(req: AnalyzeNegotiationRequest):
    """Analyze a completed negotiation and provide feedback."""
    scenario = ALL_SCENARIOS.get(req.scenario_id, {})
    starting_price = scenario.get("starting_price", 0)
    target_price = scenario.get("target_price", 0)
    batna = scenario.get("batna", 0)
    current_price = 0
    relationship_score = 50

    if req.messages:
        for msg in req.messages:
            if "opponent" in msg:
                pass

    final_price = current_price
    success = False

    if scenario.get("id") == "car_deal":
        if final_price <= target_price:
            success = True
        elif final_price <= batna:
            success = True
    else:
        if final_price >= target_price:
            success = True
        elif final_price >= batna:
            success = True

    analysis = generate_analysis(
        success=success,
        final_price=final_price,
        target_price=target_price,
        batna=batna,
        messages=req.messages,
        relationship_score=relationship_score,
        scenario_name=scenario.get("name", "Unknown")
    )

    return analysis


def generate_analysis(success: bool, final_price: int, target_price: int,
                  batna: int, messages: List, relationship_score: int,
                  scenario_name: str) -> Dict:
    """Generate detailed analysis report for a negotiation."""
    price_diff = abs(final_price - target_price)

    if success:
        result = "成功"
        result_color = "green"
        result_desc = "恭喜！你成功达成了目标。"
    else:
        result = "未达成"
        result_color = "red"

    if scenario_name == "二手车谈判":
        if final_price > batna:
            result_desc = "最终价格超过了你的BATNA，本可以放弃谈判或寻找其他选择。"
        else:
            result_desc = "价格还在可接受范围内，但未达到目标价。继续练习！"
    else:
        if final_price < batna:
            result_desc = "最终薪资低于你的BATNA，可能需要重新考虑这个机会。"
        else:
            result_desc = "薪资还在可接受范围内，但未达到目标。继续练习！"

    strengths = []
    weaknesses = []
    recommendations = []

    if relationship_score > 70:
        strengths.append("建立了良好的关系氛围，这对长期谈判很重要")
    elif relationship_score < 40:
        weaknesses.append("谈判过程中关系紧张，可能影响了结果")

    if len(messages) < 5:
        weaknesses.append("谈判回合数较少，可能没有充分探索对方底线")
        recommendations.append("尝试更多回合的谈判，逐步建立信任和了解对方")

    text_content = ' '.join([msg.get('user', '') + msg.get('opponent', '') for msg in messages])

    if 'batna' in text_content.lower() or '替代' in text_content or '其他选择' in text_content:
        strengths.append("成功运用了BATNA概念")
    else:
        recommendations.append("尝试在谈判中提及或运用你的BATNA（最佳替代方案）")

    if '为什么' in text_content or 'why' in text_content.lower() or '需求' in text_content:
        strengths.append("关注了对方的真实需求和利益，而非仅仅争论价格")
    else:
        recommendations.append("尝试问'为什么'来了解对方的真实需求")

    if '双赢' in text_content or 'win-win' in text_content.lower() or '对双方' in text_content:
        strengths.append("使用了合作性语言，有助于创造双赢局面")

    if '威胁' in text_content or 'threat' in text_content.lower():
        weaknesses.append("使用了威胁性语言，可能损害长期关系")

    return {
        "result": result,
        "result_color": result_color,
        "result_description": result_desc,
        "final_price": final_price,
        "target_price": target_price,
        "batna": batna,
        "price_difference": price_diff,
        "relationship_score": relationship_score,
        "turn_count": len(messages),
        "strengths": strengths,
        "weaknesses": weaknesses,
        "recommendations": recommendations,
        "skills_used": extract_skills_from_messages(text_content)
    }


def extract_skills_from_messages(text: str) -> List[str]:
    """Extract which skills were potentially used in the conversation."""
    skills_used = []
    skill_keywords = {
        "大吃一惊": ["震惊", "惊讶", "哇", "什么"],
        "老虎钳": ["比这更好", "得比这好"],
        "蚕食策略": ["还有一件事", "能不能顺便", "送个"],
        "假装离开": ["算了", "别处看看", "走", "不谈了"],
        "黑白脸": ["老板", "经理", "财务部", "不同意"],
        "人与事分离": ["问题本身", "对人", "不是针对"],
        "关注利益": ["为什么", "需求", "真正想要"],
        "BATNA": ["替代", "其他选择", "还有地方"],
        "创造选项": ["其他办法", "换个方式", "除了"]
    }

    for skill_name, keywords in skill_keywords.items():
        for keyword in keywords:
            if keyword in text:
                skills_used.append(skill_name)
                break

    return list(set(skills_used))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8700)
