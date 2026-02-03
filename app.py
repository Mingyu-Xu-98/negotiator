"""
Deal Dojo - Real-time Negotiation Simulator
A web app to practice negotiation skills from:
- "Secrets of Power Negotiating" (Roger Dawson)
- "Getting to Yes" (Harvard)
"""

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Dict, List
import os
import json

app = FastAPI(title="Deal Dojo", description="Real-time Negotiation Simulator")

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
        "car_deal": {
            "id": "car_deal",
            "name": "二手车谈判",
            "description": "与车商谈判购买一辆2018年本田思域",
            "opponent_name": "王经理（车商）",
            "opponent_role": "你是二手车经销商王经理，一个经验丰富的谈判者。你性格强硬但友善，擅长使用各种谈判策略。",
            "starting_price": 5000,
            "target_price": 4500,
            "batna": 5500,
            "context": "你正在购买一辆2018年的本田思域，里程数8.5万公里。对方要价5,000元。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "以4500元或更低的价格购买这辆车",
            "success_criteria": "成交价格低于或等于目标价格",
            "max_rounds": 20
        },
        "salary": {
            "id": "salary",
            "name": "薪资谈判",
            "description": "与上司谈判薪资涨幅",
            "opponent_name": "李经理（你的上司）",
            "opponent_role": "你是李经理，一位公正但谨慎的公司管理者。你在公司管理层工作多年，善于平衡公司利益和员工需求。",
            "starting_price": 100000,
            "target_price": 120000,
            "batna": 105000,
            "context": "你在公司工作了2年，目前年薪是100,000元。",
            "currency": "¥",
            "is_default": True,
            "scenario_type": "value",
            "goal_description": "争取年薪涨到120,000元",
            "success_criteria": "获得的涨幅达到或超过目标",
            "max_rounds": 20
        },
        "orange_dispute": {
            "id": "orange_dispute",
            "name": "橙子之争（哈佛经典）",
            "description": "与你的姐姐争夺最后一个橙子",
            "opponent_name": "姐姐",
            "opponent_role": "你是姐姐，你急需这个橙子的皮来做一个蛋糕，这是妈妈生日的惊喜。你不知道妹妹为什么也想要这个橙子。",
            "starting_price": 0,
            "target_price": 0,
            "batna": 0,
            "context": "厨房里只剩最后一个橙子了。你想用它榨橙汁喝，但姐姐也说她需要这个橙子。你们必须通过谈判解决这个问题。",
            "currency": "",
            "is_default": True,
            "scenario_type": "non_value",
            "goal_description": "获得你真正需要的东西（橙汁），同时维护姐妹关系",
            "success_criteria": "找到满足双方核心利益的创造性解决方案",
            "max_rounds": 15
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


# =============================================================================
# API ROUTES
# =============================================================================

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
    uvicorn.run(app, host="0.0.0.0", port=8000)
