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
            "is_default": True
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
            "is_default": True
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
            "current_price": default_scenario["starting_price"],
            "relationship_score": 50,
            "scenario": default_scenario["id"],
            "messages": [],
            "turn_count": 0,
            "opponent_active_skill": None
        }

    return sessions[session_id]

def reset_session(session_id: str, scenario_id: str = "car_deal") -> Dict:
    """Reset a session with specified scenario."""
    scenario = ALL_SCENARIOS.get(scenario_id, list(ALL_SCENARIOS.values())[0])

    session = {
            "current_price": scenario["starting_price"],
            "relationship_score": 50,
            "scenario": scenario_id,
            "messages": [],
            "turn_count": 0,
            "opponent_active_skill": None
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
    starting_price: int
    target_price: int
    batna: int
    context: str
    currency: str = "¥"

class AnalyzeNegotiationRequest(BaseModel):
    scenario_id: str
    messages: List[Dict]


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
        "starting_price": req.starting_price,
        "target_price": req.target_price,
        "batna": req.batna,
        "context": req.context,
        "currency": req.currency,
        "is_default": False
    }

    ALL_SCENARIOS[scenario_id] = new_scenario
    save_scenarios(ALL_SCENARIOS)

    return new_scenario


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
        "opponent_active_skill": session.get("opponent_active_skill")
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
        "opponent_active_skill": session["opponent_active_skill"]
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
