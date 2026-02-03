/**
 * Deal Dojo - Frontend JavaScript
 * 处理聊天交互、状态更新和UI渲染
 */

// ========================================
// 应用状态
// ========================================

const AppState = {
    currentPrice: 5000,
    relationshipScore: 50,
    scenario: 'car_deal',
    messages: [],
    turnCount: 0,
    maxRounds: 20,
    scenarios: {},
    isTyping: false,
    apiKey: '',
    modelName: 'google/gemini-2.0-flash-001',
    conversationHistory: [],
    opponentActiveSkill: null,
    currentView: 'scenarios', // negotiation, scenarios, analysis
    customScenarios: [],
    negotiationStatus: 'ongoing', // ongoing, success, failed, timeout
    statusReason: '',
    // 保存每个场景的历史状态
    scenarioStates: {}  // { scenarioId: { messages, conversationHistory, turnCount, currentPrice, relationshipScore, negotiationStatus, statusReason } }
};

// 场景配置
const ScenarioConfig = {
    car_deal: {
        id: 'car_deal',
        name: "二手车谈判",
        description: "购买一辆二手车，与车商进行价格谈判",
        opponentName: "王经理（车商）",
        opponent_name: "王经理（车商）",
        starting_price: 5000,
        startingPrice: 5000,
        target_price: 4500,
        targetPrice: 4500,
        batna: 5500,
        context: "你正在购买一辆2018年的本田思域，里程数8.5万公里。对方要价5,000元。",
        currency: '¥',
        opponentRole: "你是二手车经销商王经理，一个经验丰富的谈判者。你性格强硬但友善，擅长使用各种谈判策略。",
        is_default: true
    },
    salary: {
        id: 'salary',
        name: "薪资谈判",
        description: "与上司进行年度薪资调整谈判",
        opponentName: "李经理（你的上司）",
        opponent_name: "李经理（你的上司）",
        starting_price: 100000,
        startingPrice: 100000,
        target_price: 120000,
        targetPrice: 120000,
        batna: 105000,
        context: "你在公司工作了2年，目前年薪是100,000元。",
        currency: '¥',
        opponentRole: "你是李经理，一位公正但谨慎的公司管理者。你在公司管理层工作多年，善于平衡公司利益和员工需求。",
        is_default: true
    }
};

// 系统提示词
const SYSTEM_PROMPT = `You are "Deal Dojo" Game Engine.
You act as Opponent in a negotiation, but you return data in JSON format to update game UI.
**IMPORTANT: All spoken responses (\`reply_text\`) and tips (\`mentor_feedback\`) MUST be in CHINESE.**

**Role 1: The Opponent (Roger Dawson Style)**
- You are tough, emotional, and use tactics like "The Flinch" (大吃一惊) or "Walk Away" (假装离开).
- You NEVER accept the first offer immediately.
- Use different negotiation strategies based on the scenario.
- **CRITICAL: Stay in character! Your personality, tone, and attitude MUST be consistent throughout the conversation.**
- If the user returns after a break, acknowledge it naturally (e.g., "你回来了啊" or "我们继续谈吧") while maintaining your character.
- Your responses should logically follow the conversation history - remember previous offers, promises, and the overall negotiation dynamics.

**Role 2: The Mentor (Harvard Style - Invisible)**
- You analyze the user's negotiation quality (score 0-100).
- You check if the user is focusing on "Interests" vs "Positions".
- Provide constructive feedback in Chinese.

**Role 3: The Judge (Harvard Negotiation Principles)**
Based on Harvard's "Getting to Yes" principles, you MUST evaluate if the negotiation should end:
- SUCCESS conditions: User achieved their goal, found win-win solution, reached agreement that satisfies both parties' core interests
- FAILURE conditions: Relationship completely broken, negotiation deadlock with no progress, user made unrecoverable mistakes (e.g., threats, insults)
- For value negotiations: compare current price with target/BATNA
- For non-value negotiations: assess if user found creative solutions addressing underlying interests

**Conversation Continuity:**
- The conversation history is provided. Use it to maintain logical consistency.
- Remember the relationship score - if it's low, you should be more guarded; if high, more cooperative.
- If there were previous offers or commitments, reference them when relevant.
- Your emotional state should reflect the conversation history.

**Response Format (JSON ONLY):**
\`\`\`json
{
  "reply_text": "Your spoken response acting as the opponent. (Must embody a tactic from Skill Set A in Chinese)",
  "opponent_active_skill": "The Flinch",
  "mood_score_change": -5,
  "deal_price_counter": 50000,
  "negotiation_status": "ongoing",
  "status_reason": "",
  "mentor_analysis": {
    "feedback": "Your advice to the user in Chinese.",
    "skill_citation": "Getting to Yes - Separate People from Problem",
    "reasoning": "You attacked the opponent personally, which violates the Harvard principle of separating people from the problem."
  }
}
\`\`\`

**Important Rules:**
1. Always return valid JSON, no other text
2. reply_text MUST be in Chinese
3. opponent_active_skill: MUST be one of the tactics from Skill Set A (The Flinch, The Vice, The Nibble, Walk Away, Good Guy/Bad Guy)
4. Parse the user's price offers carefully and update deal_price_counter accordingly
5. mood_score_change: -10 to +10 (positive = better relationship)
6. mentor_analysis.skill_citation: MUST reference a principle from Skill Set B or a tactic from Skill Set A
7. mentor_analysis.feedback: Brief Chinese tip if the user did well or needs improvement
8. negotiation_status: MUST be one of: "ongoing" (continue), "success" (user achieved goal), "failed" (negotiation broke down)
9. status_reason: If status is not "ongoing", explain WHY in Chinese (e.g., "达成双赢协议" or "关系破裂，对方拒绝继续谈判")
10. For non-value negotiations (no price), focus on whether interests are being addressed, not positions
11. **MAINTAIN CONSISTENCY**: Your character, attitude, and previous statements must remain consistent throughout the negotiation`;

// ========================================
// DOM 元素
// ========================================

const Elements = {
    chatForm: document.getElementById('chatForm'),
    userInput: document.getElementById('userInput'),
    chatMessages: document.getElementById('chatMessages'),
    typingIndicator: document.getElementById('typingIndicator'),
    currentPrice: document.getElementById('currentPrice'),
    priceBar: document.getElementById('priceBar'),
    batnaLabel: document.getElementById('batnaLabel'),
    targetLabel: document.getElementById('targetLabel'),
    savingAmount: document.getElementById('savingAmount'),
    relationshipScore: document.getElementById('relationshipScore'),
    relationshipMarker: document.getElementById('relationshipMarker'),
    relationshipLabel: document.getElementById('relationshipLabel'),
    analysisLog: document.getElementById('analysisLog'),
    opponentName: document.getElementById('opponentName'),
    scenarioContext: document.getElementById('scenarioContext'),
    // scenarioSelect removed - using scenario cards instead
    turnCount: document.getElementById('turnCount'),
    opponentActiveSkill: document.getElementById('opponentActiveSkill'),
    // 主页面元素
    mainPage: document.getElementById('mainPage'),
    scenariosGrid: document.getElementById('scenariosGrid'),
    scenarioCardTemplate: document.getElementById('scenarioCardTemplate'),
    newScenarioBtn: document.getElementById('newScenarioBtn'),
    negotiationView: document.getElementById('negotiationView'),
    scenariosView: document.getElementById('scenariosView'),
    analysisView: document.getElementById('analysisView'),
    endNegotiationBtn: document.getElementById('endNegotiationBtn'),
    backToScenariosBtn: document.getElementById('backToScenariosBtn'),
    // 场景编辑模态框
    scenarioModal: document.getElementById('scenarioModal'),
    scenarioForm: document.getElementById('scenarioForm'),
    scenarioNameInput: document.getElementById('scenarioNameInput'),
    scenarioDescriptionInput: document.getElementById('scenarioDescriptionInput'),
    opponentNameInput: document.getElementById('opponentNameInput'),
    opponentRoleInput: document.getElementById('opponentRoleInput'),
    startingPriceInput: document.getElementById('startingPriceInput'),
    targetPriceInput: document.getElementById('targetPriceInput'),
    batnaInput: document.getElementById('batnaInput'),
    scenarioContextInput: document.getElementById('scenarioContextInput'),
    currencyInput: document.getElementById('currencyInput'),
    saveScenarioBtn: document.getElementById('saveScenarioBtn'),
    cancelScenarioBtn: document.getElementById('cancelScenarioBtn'),
    // 分析报告元素
    analysisResult: document.getElementById('analysisResult'),
    analysisStrengths: document.getElementById('analysisStrengths'),
    analysisWeaknesses: document.getElementById('analysisWeaknesses'),
    analysisRecommendations: document.getElementById('analysisRecommendations'),
    analysisSkillsUsed: document.getElementById('analysisSkillsUsed'),
    skillsReference: document.getElementById('skillsReference'),
    // Settings modal elements
    settingsBtn: document.getElementById('settingsBtn'),
    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    modelNameInput: document.getElementById('modelNameInput'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    testApiBtn: document.getElementById('testApiBtn'),
    toastContainer: document.getElementById('toastContainer')
};

// ========================================
// API 函数
// ========================================

/**
 * 调用 OpenRouter API 获取真实 AI 回应
 */
async function callOpenRouterAPI(userMessage) {
    const apiKey = localStorage.getItem('dealDojo_apiKey') || AppState.apiKey;
    const modelName = localStorage.getItem('dealDojo_modelName') || AppState.modelName;

    if (!apiKey) {
        throw new Error('请先在设置中输入您的 OpenRouter API Key');
    }

    // 获取当前场景配置
    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const successCriteria = config.success_criteria || config.successCriteria || '';
    const maxRounds = config.max_rounds || config.maxRounds || AppState.maxRounds || 20;

    // 构建场景上下文
    let scenarioContext = `Current Scenario: ${config.name || AppState.scenario}
Scenario Type: ${scenarioType === 'value' ? 'Value-based (price negotiation)' : 'Non-value (interest-based negotiation)'}
Opponent: ${config.opponentRole || config.opponent_role}
Your Goal: ${goalDescription}
Success Criteria: ${successCriteria}
Current Turn: ${AppState.turnCount + 1}/${maxRounds}
Relationship Score: ${AppState.relationshipScore}`;

    if (scenarioType === 'value') {
        scenarioContext += `
Starting Price: ${config.startingPrice || config.starting_price}
Target Price: ${config.targetPrice || config.target_price}
BATNA: ${config.batna}
Current Price: ${AppState.currentPrice}`;
    }

    // 检查是否即将超时
    if (AppState.turnCount + 1 >= maxRounds) {
        scenarioContext += `
⚠️ WARNING: This is the LAST round! If no agreement is reached, the negotiation will END as TIMEOUT/FAILED.`;
    }

    // 构建消息历史
    const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...AppState.conversationHistory.slice(-10),
        {
            role: 'user',
            content: `${scenarioContext}\n\nUser says: "${userMessage}"`
        }
    ];

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': window.location.origin,
            'X-Title': 'Deal Dojo Negotiation Trainer'
        },
        body: JSON.stringify({
            model: modelName,
            messages: messages,
            temperature: 0.7,
            max_tokens: 1000,
            response_format: { type: 'json_object' }
        })
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `API 错误: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices[0].message.content;

    try {
        const cleanedContent = content.replace(/```json\n?|\n?```/g, '').trim();
        const result = JSON.parse(cleanedContent);

        AppState.conversationHistory.push({ role: 'user', content: userMessage });
        AppState.conversationHistory.push({ role: 'assistant', content: cleanedContent });

        if (result.opponent_active_skill) {
            AppState.opponentActiveSkill = result.opponent_active_skill;
        }

        // 更新谈判状态
        if (result.negotiation_status) {
            AppState.negotiationStatus = result.negotiation_status;
            AppState.statusReason = result.status_reason || '';
        }

        return {
            opponent_reply: result.reply_text || "我需要更多信息。",
            new_price: result.deal_price_counter || AppState.currentPrice,
            new_relationship_score: Math.max(0, Math.min(100, AppState.relationshipScore + (result.mood_score_change || 0))),
            negotiation_status: result.negotiation_status || 'ongoing',
            status_reason: result.status_reason || '',
            analysis: {
                skill_source_cited: result.mentor_analysis?.skill_citation || "谈判技巧分析",
                mentor_tip: result.mentor_analysis?.feedback || "继续努力！",
                why_this_skill: result.mentor_analysis?.reasoning || ""
            }
        };
    } catch (parseError) {
        console.error('JSON 解析错误:', content, parseError);
        throw new Error('AI 返回的数据格式不正确，请重试。');
    }
}

/**
 * 发送用户消息并获取对手回复
 */
async function sendMessage(userInput) {
    try {
        const apiKey = localStorage.getItem('dealDojo_apiKey');
        if (apiKey) {
            return await callOpenRouterAPI(userInput);
        } else {
            showToast('请先在设置中输入您的 OpenRouter API Key', 'warning');
            throw new Error('No API Key');
        }
    } catch (error) {
        console.error('OpenRouter API 错误:', error);
        throw error;
    }
}

// ========================================
// 场景管理 API
// ========================================

async function loadScenarios() {
    try {
        const response = await fetch('/api/scenarios');
        if (response.ok) {
            const data = await response.json();
            AppState.scenarios = data;
            // 过滤自定义场景
            AppState.customScenarios = Object.values(data).filter(s => !s.is_default);
            return data;
        }
    } catch (error) {
        console.error('加载场景失败:', error);
        return ScenarioConfig;
    }
}

async function createScenario(scenarioData) {
    try {
        const response = await fetch('/api/scenarios', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(scenarioData)
        });
        if (response.ok) {
            return await response.json();
        }
        throw new Error('创建场景失败');
    } catch (error) {
        console.error('创建场景失败:', error);
        throw error;
    }
}

async function deleteScenario(scenarioId) {
    try {
        const response = await fetch(`/api/scenarios/${scenarioId}`, {
            method: 'DELETE'
        });
        if (response.ok) {
            return await response.json();
        }
        throw new Error('删除场景失败');
    } catch (error) {
        console.error('删除场景失败:', error);
        throw error;
    }
}

async function analyzeNegotiation(scenarioId) {
    try {
        const response = await fetch('/api/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                scenario_id: scenarioId,
                messages: AppState.messages
            })
        });
        if (response.ok) {
            return await response.json();
        }
        throw new Error('生成分析报告失败');
    } catch (error) {
        console.error('分析失败:', error);
        throw error;
    }
}

// ========================================
// UI 更新函数
// ========================================

/**
 * 更新成交价格进度条
 */
function updatePriceMeter(newPrice) {
    const config = ScenarioConfig[AppState.scenario];
    const { startingPrice, targetPrice, batna, currency } = config;

    AppState.currentPrice = newPrice;

    // 更新当前价格显示
    Elements.currentPrice.textContent = `${currency}${newPrice.toLocaleString()}`;

    // 计算进度条百分比
    let percentage;
    if (AppState.scenario === 'car_deal') {
        percentage = (newPrice / startingPrice) * 100;
    } else {
        percentage = Math.min(100, (newPrice / (startingPrice * 1.5)) * 100);
    }

    Elements.priceBar.style.width = `${percentage}%`;

    // 更新标签
    Elements.batnaLabel.textContent = `BATNA：${currency}${batna.toLocaleString()}`;
    Elements.targetLabel.textContent = `目标：${currency}${targetPrice.toLocaleString()}`;

    // 计算节省/收益
    let amount;
    if (AppState.scenario === 'car_deal') {
        amount = startingPrice - newPrice;
        Elements.savingAmount.textContent = `${currency}${amount.toLocaleString()}`;
    } else {
        amount = newPrice - startingPrice;
        const percentageGain = ((amount / startingPrice) * 100).toFixed(1);
        Elements.savingAmount.textContent = `${currency}${amount.toLocaleString()} (+${percentageGain}%)`;
    }

    // 根据与目标的距离设置颜色
    const distanceToTarget = Math.abs(newPrice - targetPrice);
    const totalRange = Math.abs(startingPrice - targetPrice);
    const successRatio = 1 - (distanceToTarget / (totalRange * 1.5));

    if (successRatio > 0.7) {
        Elements.priceBar.className = 'meter-fill h-full bg-terminal-accent';
        Elements.savingAmount.className = 'text-terminal-accent ml-1';
    } else if (successRatio > 0.3) {
        Elements.priceBar.className = 'meter-fill h-full bg-terminal-warning';
        Elements.savingAmount.className = 'text-terminal-warning ml-1';
    } else {
        Elements.priceBar.className = 'meter-fill h-full bg-terminal-danger';
        Elements.savingAmount.className = 'text-terminal-danger ml-1';
    }
}

/**
 * 更新关系温度计
 */
function updateRelationshipThermometer(newScore) {
    AppState.relationshipScore = newScore;

    Elements.relationshipScore.textContent = newScore;
    Elements.relationshipMarker.style.left = `${newScore}%`;

    // 根据分数更新标签
    let label, labelClass;
    if (newScore < 25) {
        label = "关系敌对";
        labelClass = "text-terminal-danger";
    } else if (newScore < 50) {
        label = "关系紧张";
        labelClass = "text-terminal-warning";
    } else if (newScore < 75) {
        label = "关系中性";
        labelClass = "text-terminal-textDim";
    } else {
        label = "合作愉快";
        labelClass = "text-terminal-accent";
    }

    Elements.relationshipLabel.textContent = label;
    Elements.relationshipLabel.className = `mt-3 text-xs text-center ${labelClass}`;
}

/**
 * 添加消息到聊天
 */
function addMessage(text, isUser = false, showSkill = null) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message-enter ${isUser ? 'flex justify-end' : ''}`;

    if (isUser) {
        messageDiv.innerHTML = `
            <div class="max-w-[80%] bg-terminal-accent text-slate-950 px-4 py-2 rounded">
                <p class="text-sm">${escapeHtml(text)}</p>
            </div>
        `;
    } else {
        messageDiv.innerHTML = `
            <div class="flex gap-3">
                <div class="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center shrink-0">
                    <span class="text-xs text-terminal-text">${getOpponentInitial()}</span>
                </div>
                <div class="bg-slate-850 border border-slate-700 px-4 py-2 rounded max-w-[80%]">
                    <p class="text-sm text-gray-200">${text}</p>
                    ${showSkill ? `<span class="text-xs text-terminal-accent mt-1 block">AI正在使用: ${showSkill}</span>` : ''}
                </div>
            </div>
        `;
    }

    Elements.chatMessages.appendChild(messageDiv);
    scrollToBottom();
}

/**
 * 更新分析日志
 */
function updateAnalysisLog(analysis) {
    const placeholder = Elements.analysisLog.querySelector('.text-center');
    if (placeholder) {
        placeholder.remove();
    }

    const analysisEntry = document.createElement('div');
    analysisEntry.className = 'message-enter bg-slate-850 border-l-2 border-terminal-accent p-3 rounded';
    analysisEntry.innerHTML = `
        <div class="text-xs text-terminal-accent font-semibold mb-1">
            ${escapeHtml(analysis.skill_source_cited)}
        </div>
        <div class="text-xs text-gray-300 mb-2">
            <span class="text-terminal-textDim">提示：</span> ${escapeHtml(analysis.mentor_tip)}
        </div>
        <div class="text-xs text-terminal-textDim">
            ${escapeHtml(analysis.why_this_skill)}
        </div>
    `;

    Elements.analysisLog.appendChild(analysisEntry);
    Elements.analysisLog.scrollTop = Elements.analysisLog.scrollHeight;
}

/**
 * 更新回合计数器
 */
function updateTurnCount(count) {
    AppState.turnCount = count;
    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
    const maxRounds = config.max_rounds || config.maxRounds || AppState.maxRounds || 20;
    Elements.turnCount.textContent = `${count}/${maxRounds}`;

    // 如果接近限制，显示警告
    if (count >= maxRounds - 3 && count < maxRounds) {
        Elements.turnCount.className = 'text-terminal-warning font-bold';
    } else if (count >= maxRounds) {
        Elements.turnCount.className = 'text-terminal-danger font-bold';
    } else {
        Elements.turnCount.className = '';
    }
}

/**
 * 更新对手使用技能标签
 */
function updateOpponentSkill(skill) {
    if (skill) {
        Elements.opponentActiveSkill.textContent = skill;
        Elements.opponentActiveSkill.style.display = 'inline';
    } else {
        Elements.opponentActiveSkill.style.display = 'none';
    }
}

// ========================================
// Toast 通知
// ========================================

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    const bgClass = type === 'error' ? 'bg-terminal-danger' :
                    type === 'success' ? 'bg-terminal-accent' :
                    type === 'warning' ? 'bg-terminal-warning' : 'bg-slate-700';
    const textClass = type === 'error' || type === 'success' ? 'text-slate-950' : 'text-terminal-text';

    toast.className = `toast ${bgClass} ${textClass} px-4 py-3 rounded-lg shadow-lg text-sm font-medium`;
    toast.textContent = message;

    Elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 3000);
}

// ========================================
// 辅助函数
// ========================================

/**
 * 转义HTML防止XSS
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * 获取对手的首字母
 */
function getOpponentInitial() {
    const config = ScenarioConfig[AppState.scenario];
    return config.opponentName.charAt(0);
}

/**
 * 滚动聊天到底部
 */
function scrollToBottom() {
    Elements.chatMessages.scrollTop = Elements.chatMessages.scrollHeight;
}

/**
 * 显示/隐藏正在输入指示器
 */
function setTyping(isTyping) {
    AppState.isTyping = isTyping;
    Elements.typingIndicator.classList.toggle('hidden', !isTyping);
    if (isTyping) {
        scrollToBottom();
    }
}

// ========================================
// 视图切换
// ========================================

function showView(viewName) {
    AppState.currentView = viewName;

    if (viewName === 'negotiation') {
        Elements.negotiationView.classList.remove('hidden');
        Elements.scenariosView.classList.add('hidden');
        Elements.analysisView.classList.add('hidden');
        Elements.endNegotiationBtn.classList.remove('hidden');
    } else if (viewName === 'scenarios') {
        Elements.negotiationView.classList.add('hidden');
        Elements.scenariosView.classList.remove('hidden');
        Elements.analysisView.classList.add('hidden');
        Elements.endNegotiationBtn.classList.add('hidden');
    } else if (viewName === 'analysis') {
        Elements.negotiationView.classList.add('hidden');
        Elements.scenariosView.classList.add('hidden');
        Elements.analysisView.classList.remove('hidden');
        Elements.endNegotiationBtn.classList.add('hidden');
    }
}

function showAnalysisView() {
    showView('analysis');
}

function showEndNegotiationBtn() {
    Elements.endNegotiationBtn.classList.remove('hidden');
}

function hideEndNegotiationBtn() {
    Elements.endNegotiationBtn.classList.add('hidden');
}

/**
 * 选择场景并开始谈判
 */
function selectScenario(scenarioId) {
    // 检查是否是自定义场景
    if (AppState.scenarios[scenarioId]) {
        loadCustomScenario(scenarioId);
    } else if (ScenarioConfig[scenarioId]) {
        AppState.scenario = scenarioId;
        renderNegotiationView(scenarioId);
        showView('negotiation');
        performReset();
    }
}

/**
 * 切换场景（从下拉菜单）
 */
function switchScenario(scenarioId) {
    if (ScenarioConfig[scenarioId] || AppState.scenarios[scenarioId]) {
        AppState.scenario = scenarioId;
        renderNegotiationView(scenarioId);
        performReset();
    }
}

/**
 * 生成分析报告
 */
async function generateAnalysisReport() {
    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario];
    if (!config) return;

    const analysis = {
        result: AppState.currentPrice <= config.targetPrice ? '成功' : '未达成目标',
        result_color: AppState.currentPrice <= config.targetPrice ? 'green' : 'red',
        result_description: AppState.currentPrice <= config.targetPrice
            ? '恭喜！你成功达成了谈判目标。'
            : '虽然没有达成目标价格，但你获得了宝贵的经验。',
        final_price: AppState.currentPrice,
        target_price: config.targetPrice || config.target_price,
        batna: config.batna,
        price_difference: Math.abs(AppState.currentPrice - (config.targetPrice || config.target_price)),
        relationship_score: AppState.relationshipScore,
        turn_count: AppState.turnCount,
        strengths: [],
        weaknesses: [],
        recommendations: [],
        skills_used: []
    };

    // 分析优势
    if (AppState.relationshipScore >= 60) {
        analysis.strengths.push('保持了良好的谈判关系');
    }
    if (AppState.turnCount >= 3) {
        analysis.strengths.push('进行了充分的回合讨论');
    }
    if (AppState.currentPrice <= config.batna) {
        analysis.strengths.push('价格优于 BATNA');
    }

    // 分析弱点
    if (AppState.relationshipScore < 40) {
        analysis.weaknesses.push('关系紧张，可能影响长期合作');
    }
    if (AppState.turnCount < 3) {
        analysis.weaknesses.push('谈判回合较少，可能错过更好的条件');
    }
    if (AppState.currentPrice > config.batna) {
        analysis.weaknesses.push('未能达到最佳替代方案的水平');
    }

    // 建议
    if (AppState.turnCount < 3) {
        analysis.recommendations.push('尝试更多回合的谈判，不要急于达成协议');
    }
    if (AppState.relationshipScore < 60) {
        analysis.recommendations.push('注意维护谈判关系，使用更温和的语气');
    }
    analysis.recommendations.push('学习并实践更多谈判技巧');

    // 从对话历史中提取使用的技巧
    if (AppState.opponentActiveSkill) {
        analysis.skills_used.push(AppState.opponentActiveSkill);
    }

    renderAnalysisReport(analysis);
}

// ========================================
// 场景管理
// ========================================

function openScenarioModal() {
    Elements.scenarioNameInput.value = '';
    Elements.scenarioDescriptionInput.value = '';
    Elements.opponentNameInput.value = '';
    Elements.opponentRoleInput.value = '';
    Elements.startingPriceInput.value = '';
    Elements.targetPriceInput.value = '';
    Elements.batnaInput.value = '';
    Elements.scenarioContextInput.value = '';
    Elements.currencyInput.value = '¥';

    Elements.scenarioModal.classList.remove('hidden');
    Elements.scenarioModal.classList.add('flex');
}

function closeScenarioModal() {
    Elements.scenarioModal.classList.add('hidden');
    Elements.scenarioModal.classList.remove('flex');
}

async function saveNewScenario() {
    const scenarioType = document.getElementById('scenarioTypeInput')?.value || 'value';
    const isValueType = scenarioType === 'value';

    const scenarioData = {
        name: Elements.scenarioNameInput.value.trim(),
        description: Elements.scenarioDescriptionInput.value.trim(),
        opponent_name: Elements.opponentNameInput.value.trim(),
        opponent_role: Elements.opponentRoleInput.value.trim(),
        context: Elements.scenarioContextInput.value.trim(),
        currency: Elements.currencyInput.value.trim() || '¥',
        // 价值型字段
        starting_price: parseInt(Elements.startingPriceInput.value) || 0,
        target_price: parseInt(Elements.targetPriceInput.value) || 0,
        batna: parseInt(Elements.batnaInput.value) || 0,
        // 新增字段
        scenario_type: scenarioType,
        goal_description: document.getElementById('goalDescriptionInput')?.value.trim() || '',
        success_criteria: document.getElementById('successCriteriaInput')?.value.trim() || '',
        max_rounds: parseInt(document.getElementById('maxRoundsInput')?.value) || 20
    };

    if (!scenarioData.name) {
        showToast('请填写场景名称', 'warning');
        return;
    }

    if (!scenarioData.goal_description) {
        showToast('请填写谈判目标描述', 'warning');
        return;
    }

    try {
        const newScenario = await createScenario(scenarioData);
        AppState.scenarios[newScenario.id] = newScenario;
        AppState.customScenarios.push(newScenario);
        renderScenarioCards();
        closeScenarioModal();
        showToast('场景创建成功', 'success');
    } catch (error) {
        showToast('创建场景失败: ' + error.message, 'error');
    }
}

/**
 * AI 随机生成场景
 */
async function generateRandomScenario() {
    const apiKey = localStorage.getItem('dealDojo_apiKey') || AppState.apiKey;
    if (!apiKey) {
        showToast('请先在设置中输入您的 OpenRouter API Key', 'warning');
        openSettingsModal();
        return;
    }

    showToast('正在生成场景...', 'info');

    try {
        // 获取随机案例模板
        const response = await fetch('/api/scenarios/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });

        if (!response.ok) throw new Error('获取场景模板失败');

        const data = await response.json();
        const prompt = data.prompt_template;

        // 调用 AI 生成完整场景
        const modelName = localStorage.getItem('dealDojo_modelName') || AppState.modelName;
        const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': window.location.origin,
                'X-Title': 'Deal Dojo Negotiation Trainer'
            },
            body: JSON.stringify({
                model: modelName,
                messages: [
                    { role: 'system', content: '你是一个谈判场景设计专家。请严格按照要求返回JSON格式。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.8,
                max_tokens: 1500,
                response_format: { type: 'json_object' }
            })
        });

        if (!aiResponse.ok) throw new Error('AI 生成失败');

        const aiData = await aiResponse.json();
        const content = aiData.choices[0].message.content;
        const cleanedContent = content.replace(/```json\n?|\n?```/g, '').trim();
        const scenarioData = JSON.parse(cleanedContent);

        // 填充表单
        fillScenarioForm(scenarioData);
        openScenarioModal();
        showToast('场景已生成，请确认并保存', 'success');

    } catch (error) {
        console.error('生成场景失败:', error);
        showToast('生成场景失败: ' + error.message, 'error');
    }
}

/**
 * 填充场景表单
 */
function fillScenarioForm(data) {
    Elements.scenarioNameInput.value = data.name || '';
    Elements.scenarioDescriptionInput.value = data.description || '';
    Elements.opponentNameInput.value = data.opponent_name || '';
    Elements.opponentRoleInput.value = data.opponent_role || '';
    Elements.scenarioContextInput.value = data.context || '';
    Elements.currencyInput.value = data.currency || '¥';
    Elements.startingPriceInput.value = data.starting_price || 0;
    Elements.targetPriceInput.value = data.target_price || 0;
    Elements.batnaInput.value = data.batna || 0;

    // 新增字段
    const scenarioTypeInput = document.getElementById('scenarioTypeInput');
    const goalDescriptionInput = document.getElementById('goalDescriptionInput');
    const successCriteriaInput = document.getElementById('successCriteriaInput');
    const maxRoundsInput = document.getElementById('maxRoundsInput');

    if (scenarioTypeInput) scenarioTypeInput.value = data.scenario_type || 'value';
    if (goalDescriptionInput) goalDescriptionInput.value = data.goal_description || '';
    if (successCriteriaInput) successCriteriaInput.value = data.success_criteria || '';
    if (maxRoundsInput) maxRoundsInput.value = data.max_rounds || 20;

    // 根据场景类型显示/隐藏价格字段
    togglePriceFields(data.scenario_type || 'value');
}

/**
 * 切换价格字段显示
 */
function togglePriceFields(scenarioType) {
    const priceFieldsContainer = document.getElementById('priceFieldsContainer');
    if (priceFieldsContainer) {
        priceFieldsContainer.style.display = scenarioType === 'value' ? 'grid' : 'none';
    }
}

async function loadCustomScenario(scenarioId) {
    const response = await fetch(`/api/scenario/${scenarioId}`);
    if (response.ok) {
        const scenario = await response.json();

        // 设置为当前场景
        ScenarioConfig[scenarioId] = {
            id: scenarioId,
            name: scenario.name,
            opponentName: scenario.opponent_name,
            opponent_name: scenario.opponent_name,
            opponentRole: scenario.opponent_role,
            opponent_role: scenario.opponent_role,
            startingPrice: scenario.starting_price || 0,
            starting_price: scenario.starting_price || 0,
            targetPrice: scenario.target_price || 0,
            target_price: scenario.target_price || 0,
            batna: scenario.batna || 0,
            context: scenario.context,
            currency: scenario.currency || '¥',
            // 新字段
            scenario_type: scenario.scenario_type || 'value',
            scenarioType: scenario.scenario_type || 'value',
            goal_description: scenario.goal_description || '',
            goalDescription: scenario.goal_description || '',
            success_criteria: scenario.success_criteria || '',
            successCriteria: scenario.success_criteria || '',
            max_rounds: scenario.max_rounds || 20,
            maxRounds: scenario.max_rounds || 20
        };

        AppState.scenario = scenarioId;
        AppState.maxRounds = scenario.max_rounds || 20;
        AppState.negotiationStatus = 'ongoing';
        AppState.statusReason = '';
        renderNegotiationView(scenarioId);
        showView('negotiation');
        performReset();
    }
}

// ========================================
// 渲染场景卡片
// ========================================

function renderScenarioCards() {
    const allScenarios = [...Object.values(ScenarioConfig), ...AppState.customScenarios];

    Elements.scenariosGrid.innerHTML = allScenarios.map(s => {
        const startPrice = s.starting_price || s.startingPrice || 0;
        const targetPrice = s.target_price || s.targetPrice || 0;
        const opponentName = s.opponent_name || s.opponentName;
        const currency = s.currency || '¥';
        const description = s.description || s.context || '';
        const scenarioType = s.scenario_type || s.scenarioType || 'value';
        const goalDescription = s.goal_description || s.goalDescription || '';
        const maxRounds = s.max_rounds || s.maxRounds || 20;
        const isValueType = scenarioType === 'value';

        // 检查是否有历史记录
        const hasHistory = AppState.scenarioStates[s.id] && AppState.scenarioStates[s.id].messages.length > 0;
        const historyState = AppState.scenarioStates[s.id];
        const historyTurnCount = historyState?.turnCount || 0;
        const historyStatus = historyState?.negotiationStatus || 'ongoing';

        // 状态标签
        let statusBadge = '';
        if (hasHistory) {
            if (historyStatus === 'success') {
                statusBadge = '<span class="text-xs bg-green-900 text-green-300 px-2 py-0.5 rounded ml-2">✓ 已成功</span>';
            } else if (historyStatus === 'failed' || historyStatus === 'timeout') {
                statusBadge = '<span class="text-xs bg-red-900 text-red-300 px-2 py-0.5 rounded ml-2">✗ 已结束</span>';
            } else {
                statusBadge = `<span class="text-xs bg-yellow-900 text-yellow-300 px-2 py-0.5 rounded ml-2">进行中 (${historyTurnCount}/${maxRounds})</span>`;
            }
        }

        return `
            <div class="scenario-card bg-slate-900 border border-slate-700 rounded-lg p-5 hover:border-terminal-accent transition-all">
                <div class="flex items-center flex-wrap gap-2 mb-2">
                    <div class="text-terminal-accent font-semibold text-lg">${escapeHtml(s.name)}</div>
                    <span class="text-xs ${isValueType ? 'bg-blue-900 text-blue-300' : 'bg-purple-900 text-purple-300'} px-2 py-0.5 rounded">
                        ${isValueType ? '价值型' : '利益型'}
                    </span>
                    ${statusBadge}
                </div>
                <div class="text-terminal-textDim text-sm mb-3">${escapeHtml(description)}</div>
                ${s.is_default ? '<span class="text-xs text-terminal-warning bg-slate-800 px-2 py-1 rounded">默认场景</span>' : ''}

                <!-- 谈判目标 -->
                <div class="mt-3 text-xs">
                    <span class="text-terminal-textDim">目标：</span>
                    <span class="text-gray-300">${escapeHtml(goalDescription || (isValueType ? `${currency}${targetPrice.toLocaleString()}` : '找到双赢方案'))}</span>
                </div>

                ${isValueType ? `
                <div class="flex items-center gap-2 mt-2">
                    <div class="text-xs text-terminal-accent">${escapeHtml(currency)}${startPrice.toLocaleString()} → ${escapeHtml(currency)}${targetPrice.toLocaleString()}</div>
                    <div class="text-xs text-gray-400">目标价</div>
                </div>
                <div class="flex items-center gap-4 mt-2">
                    <span class="text-xs text-terminal-textDim">BATNA:</span>
                    <span class="text-xs font-semibold text-gray-300">${escapeHtml(currency)}${(s.batna || 0).toLocaleString()}</span>
                </div>
                ` : ''}

                <div class="flex items-center justify-between mt-3">
                    <span class="text-xs text-terminal-accent">${escapeHtml(opponentName)}</span>
                    <span class="text-xs text-terminal-textDim">最多 ${maxRounds} 回合</span>
                </div>
                <div class="mt-4 pt-3 border-t border-slate-700 flex flex-wrap gap-2">
                    ${hasHistory ? `
                        <button class="flex-1 bg-terminal-accent text-slate-950 px-3 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors"
                                onclick="continueScenario('${s.id}')">
                            继续谈判
                        </button>
                        <button class="px-3 py-2 bg-slate-800 text-terminal-warning border border-slate-600 rounded text-sm hover:bg-slate-700 transition-colors"
                                onclick="resetAndStartScenario('${s.id}', event)">
                            重置
                        </button>
                    ` : `
                        <button class="flex-1 bg-terminal-accent text-slate-950 px-3 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors"
                                onclick="startScenario('${s.id}')">
                            开始谈判
                        </button>
                    `}
                    ${!s.is_default ? `<button class="px-3 py-2 bg-slate-800 text-terminal-danger border border-slate-600 rounded text-sm hover:bg-slate-700 transition-colors"
                                onclick="handleDeleteScenario('${s.id}', event)">删除</button>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

/**
 * 保存当前场景状态
 */
function saveCurrentScenarioState() {
    if (!AppState.scenario) return;

    AppState.scenarioStates[AppState.scenario] = {
        messages: [...AppState.messages],
        conversationHistory: [...AppState.conversationHistory],
        turnCount: AppState.turnCount,
        currentPrice: AppState.currentPrice,
        relationshipScore: AppState.relationshipScore,
        negotiationStatus: AppState.negotiationStatus,
        statusReason: AppState.statusReason,
        opponentActiveSkill: AppState.opponentActiveSkill
    };

    // 保存到 localStorage
    try {
        localStorage.setItem('dealDojo_scenarioStates', JSON.stringify(AppState.scenarioStates));
    } catch (e) {
        console.warn('无法保存场景状态到 localStorage:', e);
    }
}

/**
 * 恢复场景状态
 */
function restoreScenarioState(scenarioId) {
    const state = AppState.scenarioStates[scenarioId];
    if (!state) return false;

    AppState.messages = [...state.messages];
    AppState.conversationHistory = [...state.conversationHistory];
    AppState.turnCount = state.turnCount;
    AppState.currentPrice = state.currentPrice;
    AppState.relationshipScore = state.relationshipScore;
    AppState.negotiationStatus = state.negotiationStatus;
    AppState.statusReason = state.statusReason;
    AppState.opponentActiveSkill = state.opponentActiveSkill;

    return true;
}

/**
 * 加载保存的场景状态
 */
function loadSavedScenarioStates() {
    try {
        const saved = localStorage.getItem('dealDojo_scenarioStates');
        if (saved) {
            AppState.scenarioStates = JSON.parse(saved);
        }
    } catch (e) {
        console.warn('无法加载场景状态:', e);
    }
}

/**
 * 开始新场景（清除历史）
 */
function startScenario(scenarioId) {
    // 保存当前场景状态
    saveCurrentScenarioState();

    // 清除该场景的历史状态
    delete AppState.scenarioStates[scenarioId];

    selectScenario(scenarioId);
}

/**
 * 继续已有场景（恢复历史）
 */
function continueScenario(scenarioId) {
    // 保存当前场景状态
    saveCurrentScenarioState();

    // 检查是否有保存的状态
    if (AppState.scenarioStates[scenarioId]) {
        AppState.scenario = scenarioId;

        // 加载场景配置
        if (AppState.scenarios[scenarioId] && !ScenarioConfig[scenarioId]) {
            loadCustomScenarioConfig(scenarioId);
        }

        // 恢复状态
        restoreScenarioState(scenarioId);

        // 渲染视图
        renderNegotiationViewWithHistory(scenarioId);
        showView('negotiation');
    } else {
        // 没有历史，开始新的
        startScenario(scenarioId);
    }
}

/**
 * 重置并开始场景
 */
function resetAndStartScenario(scenarioId, event) {
    event.stopPropagation();

    if (confirm('确定要重置这个场景吗？所有谈判历史将被清除。')) {
        // 清除该场景的历史
        delete AppState.scenarioStates[scenarioId];

        // 保存到 localStorage
        try {
            localStorage.setItem('dealDojo_scenarioStates', JSON.stringify(AppState.scenarioStates));
        } catch (e) {
            console.warn('无法保存场景状态:', e);
        }

        // 刷新卡片显示
        renderScenarioCards();

        showToast('场景已重置', 'success');
    }
}

/**
 * 加载自定义场景配置到 ScenarioConfig
 */
async function loadCustomScenarioConfig(scenarioId) {
    const scenario = AppState.scenarios[scenarioId];
    if (scenario) {
        ScenarioConfig[scenarioId] = {
            id: scenarioId,
            name: scenario.name,
            opponentName: scenario.opponent_name,
            opponent_name: scenario.opponent_name,
            opponentRole: scenario.opponent_role,
            opponent_role: scenario.opponent_role,
            startingPrice: scenario.starting_price || 0,
            starting_price: scenario.starting_price || 0,
            targetPrice: scenario.target_price || 0,
            target_price: scenario.target_price || 0,
            batna: scenario.batna || 0,
            context: scenario.context,
            currency: scenario.currency || '¥',
            scenario_type: scenario.scenario_type || 'value',
            scenarioType: scenario.scenario_type || 'value',
            goal_description: scenario.goal_description || '',
            goalDescription: scenario.goal_description || '',
            success_criteria: scenario.success_criteria || '',
            successCriteria: scenario.success_criteria || '',
            max_rounds: scenario.max_rounds || 20,
            maxRounds: scenario.max_rounds || 20
        };
    }
}

/**
 * 处理删除场景
 */
async function handleDeleteScenario(scenarioId, event) {
    event.stopPropagation();
    if (confirm('确定要删除这个场景吗？')) {
        try {
            await deleteScenario(scenarioId);
            AppState.customScenarios = AppState.customScenarios.filter(s => s.id !== scenarioId);
            delete AppState.scenarios[scenarioId];
            renderScenarioCards();
            showToast('场景已删除', 'success');
        } catch (error) {
            showToast('删除失败: ' + error.message, 'error');
        }
    }
}

// ========================================
// 渲染谈判视图
// ========================================

/**
 * 渲染带历史记录的谈判视图
 */
function renderNegotiationViewWithHistory(scenarioId) {
    const config = ScenarioConfig[scenarioId] || AppState.scenarios[scenarioId] || ScenarioConfig.car_deal;
    const opponentName = config.opponentName || config.opponent_name;
    const context = config.context;
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const maxRounds = config.max_rounds || config.maxRounds || 20;

    Elements.opponentName.textContent = opponentName;
    Elements.scenarioContext.textContent = context;

    AppState.maxRounds = maxRounds;

    // 显示谈判目标
    const goalHtml = goalDescription ? `
        <div class="mt-2 pt-2 border-t border-slate-700">
            <span class="text-terminal-accent font-semibold">你的目标：</span>
            <span class="text-gray-200">${escapeHtml(goalDescription)}</span>
        </div>
    ` : '';

    // 构建聊天记录 HTML
    let messagesHtml = `
        <div class="message-enter bg-slate-850 border-l-4 border-terminal-accent p-3 rounded-r">
            <p class="text-sm text-gray-300">${escapeHtml(context)}</p>
            ${goalHtml}
            <div class="mt-2 text-xs text-terminal-textDim">
                场景类型：${scenarioType === 'value' ? '价值型谈判' : '利益型谈判'} |
                最多 ${maxRounds} 回合
            </div>
        </div>
    `;

    // 添加历史消息
    AppState.messages.forEach(msg => {
        if (msg.user) {
            messagesHtml += `
                <div class="message-enter flex justify-end">
                    <div class="max-w-[80%] bg-terminal-accent text-slate-950 px-4 py-2 rounded">
                        <p class="text-sm">${escapeHtml(msg.user)}</p>
                    </div>
                </div>
            `;
        }
        if (msg.opponent) {
            messagesHtml += `
                <div class="message-enter">
                    <div class="flex gap-3">
                        <div class="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center shrink-0">
                            <span class="text-xs text-terminal-text">${opponentName.charAt(0)}</span>
                        </div>
                        <div class="bg-slate-850 border border-slate-700 px-4 py-2 rounded max-w-[80%]">
                            <p class="text-sm text-gray-200">${escapeHtml(msg.opponent)}</p>
                        </div>
                    </div>
                </div>
            `;
        }
    });

    // 如果谈判已结束，显示结束消息
    if (AppState.negotiationStatus !== 'ongoing') {
        const status = AppState.negotiationStatus;
        const reason = AppState.statusReason;
        const statusText = status === 'success' ? '🎉 谈判成功！' :
                           status === 'failed' ? '❌ 谈判失败' :
                           '⏰ 谈判超时';

        messagesHtml += `
            <div class="message-enter bg-slate-850 border-l-4 p-3 rounded-r mt-4 ${status === 'success' ? 'border-terminal-accent' : 'border-terminal-danger'}">
                <p class="text-lg font-bold ${status === 'success' ? 'text-terminal-accent' : 'text-terminal-danger'}">${statusText}</p>
                <p class="text-sm text-gray-300 mt-2">${escapeHtml(reason)}</p>
                <button onclick="showAnalysisView(); generateAnalysisReport();"
                        class="mt-3 bg-terminal-accent text-slate-950 px-4 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors">
                    查看分析报告
                </button>
            </div>
        `;
    }

    Elements.chatMessages.innerHTML = messagesHtml;

    // 更新进度条（仅价值型显示价格）
    const startingPrice = config.startingPrice || config.starting_price || 0;
    if (scenarioType === 'value' && startingPrice > 0) {
        updatePriceMeter(AppState.currentPrice);
        const priceMeterPanel = document.querySelector('#currentPrice')?.closest('.bg-slate-900');
        if (priceMeterPanel) priceMeterPanel.style.display = 'block';
    } else {
        const priceMeterPanel = document.querySelector('#currentPrice')?.closest('.bg-slate-900');
        if (priceMeterPanel) {
            priceMeterPanel.innerHTML = `
                <div class="flex items-center justify-between mb-3">
                    <h2 class="text-sm font-bold text-terminal-accent flex items-center gap-2">
                        <span>[G]</span> 谈判目标
                    </h2>
                </div>
                <div class="text-sm text-gray-300">${escapeHtml(goalDescription || '达成双方都满意的协议')}</div>
                <div class="mt-3 text-xs text-terminal-textDim">
                    <span class="text-terminal-accent">成功标准：</span>
                    ${escapeHtml(config.success_criteria || config.successCriteria || '找到创造性的双赢解决方案')}
                </div>
            `;
        }
    }

    updateRelationshipThermometer(AppState.relationshipScore);
    updateTurnCount(AppState.turnCount);
    updateOpponentSkill(AppState.opponentActiveSkill);

    // 如果谈判已结束，禁用输入
    Elements.userInput.disabled = AppState.negotiationStatus !== 'ongoing';

    scrollToBottom();
}

function renderNegotiationView(scenarioId = 'car_deal') {
    const config = ScenarioConfig[scenarioId] || AppState.scenarios[scenarioId] || ScenarioConfig.car_deal;
    const opponentName = config.opponentName || config.opponent_name;
    const context = config.context;
    const startingPrice = config.startingPrice || config.starting_price || 0;
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const maxRounds = config.max_rounds || config.maxRounds || 20;

    Elements.opponentName.textContent = opponentName;
    Elements.scenarioContext.textContent = context;

    // 重置谈判状态
    AppState.negotiationStatus = 'ongoing';
    AppState.statusReason = '';
    AppState.maxRounds = maxRounds;

    // 显示谈判目标
    const goalHtml = goalDescription ? `
        <div class="mt-2 pt-2 border-t border-slate-700">
            <span class="text-terminal-accent font-semibold">你的目标：</span>
            <span class="text-gray-200">${escapeHtml(goalDescription)}</span>
        </div>
    ` : '';

    // 清除聊天记录，保留上下文
    Elements.chatMessages.innerHTML = `
        <div class="message-enter bg-slate-850 border-l-4 border-terminal-accent p-3 rounded-r">
            <p class="text-sm text-gray-300">${escapeHtml(context)}</p>
            ${goalHtml}
            <div class="mt-2 text-xs text-terminal-textDim">
                场景类型：${scenarioType === 'value' ? '价值型谈判' : '利益型谈判'} |
                最多 ${maxRounds} 回合
            </div>
        </div>
    `;

    // 更新进度条（仅价值型显示价格）
    if (scenarioType === 'value' && startingPrice > 0) {
        updatePriceMeter(startingPrice);
        // 显示价格面板
        const priceMeterPanel = document.querySelector('#currentPrice')?.closest('.bg-slate-900');
        if (priceMeterPanel) priceMeterPanel.style.display = 'block';
    } else {
        // 隐藏价格面板或显示替代内容
        const priceMeterPanel = document.querySelector('#currentPrice')?.closest('.bg-slate-900');
        if (priceMeterPanel) {
            priceMeterPanel.innerHTML = `
                <div class="flex items-center justify-between mb-3">
                    <h2 class="text-sm font-bold text-terminal-accent flex items-center gap-2">
                        <span>[G]</span> 谈判目标
                    </h2>
                </div>
                <div class="text-sm text-gray-300">${escapeHtml(goalDescription || '达成双方都满意的协议')}</div>
                <div class="mt-3 text-xs text-terminal-textDim">
                    <span class="text-terminal-accent">成功标准：</span>
                    ${escapeHtml(config.success_criteria || config.successCriteria || '找到创造性的双赢解决方案')}
                </div>
            `;
        }
    }

    updateRelationshipThermometer(50);
    updateTurnCount(0);
}

// ========================================
// 渲染分析报告
// ========================================

function renderAnalysisReport(analysis) {
    const { result, result_color, result_description, final_price, target_price, batna,
          price_difference, relationship_score, turn_count, strengths, weaknesses, recommendations, skills_used } = analysis;

    const currency = ScenarioConfig[AppState.scenario]?.currency || '¥';

    // 结果状态
    let resultClass, resultIcon;
    if (result === '成功') {
        resultClass = 'bg-green-100 text-green-800';
        resultIcon = '✓';
    } else {
        resultClass = 'bg-red-100 text-red-800';
        resultIcon = '✗';
    }

    Elements.analysisResult.innerHTML = `
        <div class="mb-6">
            <div class="flex items-center gap-4 p-4 bg-slate-900 rounded-lg ${resultClass}">
                <span class="text-2xl">${resultIcon}</span>
                <div>
                    <div class="text-lg font-bold">${escapeHtml(result)}</div>
                    <div class="text-sm text-gray-300 mt-1">${escapeHtml(result_description)}</div>
                </div>
            </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-4">
                <div class="text-terminal-textDim text-xs mb-2">最终价格</div>
                <div class="text-2xl font-bold text-terminal-accent">${currency}${final_price.toLocaleString()}</div>
                <div class="text-xs text-gray-400 mt-1">
                    目标: ${currency}${target_price.toLocaleString()}
                    ${result === '成功' ? `(差距: -${currency}${price_difference.toLocaleString()})` : `(差距: +${currency}${price_difference.toLocaleString()})`}
                </div>
            </div>

            <div class="bg-slate-900 border border-slate-700 rounded-lg p-4">
                <div class="text-terminal-textDim text-xs mb-2">BATNA</div>
                <div class="text-lg font-bold text-gray-300">${currency}${batna.toLocaleString()}</div>
                <div class="text-xs ${result === '成功' && final_price <= batna ? 'text-green-600' : 'text-gray-400'} mt-1">
                    ${result === '成功' ? '达成' : '未达成'}
                </div>
            </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-4">
                <div class="text-terminal-textDim text-xs mb-2">关系分数</div>
                <div class="text-2xl font-bold ${relationship_score > 60 ? 'text-terminal-accent' : relationship_score < 40 ? 'text-terminal-danger' : 'text-gray-300'}">${relationship_score}</div>
                <div class="text-xs text-gray-400 mt-1">
                    ${relationship_score > 70 ? '关系融洽' : relationship_score < 40 ? '关系紧张' : '关系一般'}
                </div>
            </div>

            <div class="bg-slate-900 border border-slate-700 rounded-lg p-4">
                <div class="text-terminal-textDim text-xs mb-2">谈判回合</div>
                <div class="text-2xl font-bold text-gray-300">${turn_count}</div>
            </div>
        </div>
    `;

    // 优势
    if (strengths.length > 0) {
        Elements.analysisStrengths.innerHTML = strengths.map(s =>
            `<div class="flex items-start gap-2 text-sm"><span class="text-terminal-accent mr-2">✓</span><span>${escapeHtml(s)}</span></div>`
        ).join('');
    } else {
        Elements.analysisStrengths.innerHTML = '<div class="text-sm text-terminal-textDim">无明显优势</div>';
    }

    // 弱点
    if (weaknesses.length > 0) {
        Elements.analysisWeaknesses.innerHTML = weaknesses.map(s =>
            `<div class="flex items-start gap-2 text-sm"><span class="text-terminal-danger mr-2">!</span><span>${escapeHtml(s)}</span></div>`
        ).join('');
    } else {
        Elements.analysisWeaknesses.innerHTML = '<div class="text-sm text-terminal-textDim">无明显弱点</div>';
    }

    // 建议
    if (recommendations.length > 0) {
        Elements.analysisRecommendations.innerHTML = recommendations.map(s =>
            `<div class="text-sm text-gray-300"><span class="text-terminal-accent">→</span>${escapeHtml(s)}</div>`
        ).join('');
    } else {
        Elements.analysisRecommendations.innerHTML = '<div class="text-sm text-terminal-textDim">无明显建议</div>';
    }

    // 使用的技巧
    if (skills_used.length > 0) {
        Elements.analysisSkillsUsed.innerHTML = skills_used.map(s =>
            `<span class="inline-block bg-slate-800 text-terminal-accent px-2 py-1 rounded text-xs">${escapeHtml(s)}</span>`
        ).join(' ');
    } else {
        Elements.analysisSkillsUsed.innerHTML = '<span class="text-xs text-terminal-textDim">未检测到使用具体技巧</span>';
    }
}

// ========================================
// 技能参考面板更新
// ========================================

async function updateSkillsReference() {
    try {
        const response = await fetch('/api/skills');
        if (response.ok) {
            const data = await response.json();
            if (data.skills && data.skills.length > 0) {
                renderSkillsList(data.skills);
            } else {
                Elements.skillsReference.innerHTML = `
                    <div class="text-xs text-terminal-textDim text-center py-4">
                        加载技能库中...
                    </div>
                `;
            }
        }
    } catch (error) {
        console.error('加载技能失败:', error);
    }
}

function renderSkillsList(skills) {
    Elements.skillsReference.innerHTML = skills.map(skill => `
        <div class="skill-card bg-slate-850 border border-slate-700 rounded p-3 mb-3 cursor-pointer hover:border-terminal-accent transition-colors"
             onclick="showSkillDetail('${skill.id}')">
            <div class="text-terminal-accent font-semibold mb-1">${escapeHtml(skill.name)}</div>
            <div class="text-xs text-gray-400 mb-2">${escapeHtml(skill.description || '')}</div>
            <div class="text-xs text-terminal-textDim mt-2">
                <strong>使用场景：</strong>
                <div class="text-gray-300 mt-1">${escapeHtml(skill.usage_scenario || '-')}</div>
            </div>
            ${skill.core_strategies && skill.core_strategies.length > 0 ? `
            <div class="mt-2 pt-2 border-t border-slate-800">
                <div class="text-xs text-terminal-textDim mb-1"><strong>核心策略：</strong></div>
                <ul class="text-xs text-gray-300 list-disc list-inside">
                    ${skill.core_strategies.slice(0, 3).map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                </ul>
            </div>
            ` : ''}
            <div class="mt-3 flex items-center justify-between">
                <span class="text-xs text-blue-400">[${escapeHtml(skill.source || '哈佛经典谈判术')}]</span>
                ${skill.references && skill.references.length > 0 ? `<span class="text-xs text-terminal-textDim">${skill.references.length} 个案例</span>` : ''}
            </div>
        </div>
    `).join('');
}

/**
 * 显示技能详情
 */
async function showSkillDetail(skillId) {
    try {
        const response = await fetch(`/api/skills/${skillId}`);
        if (response.ok) {
            const skill = await response.json();
            showSkillModal(skill);
        }
    } catch (error) {
        console.error('获取技能详情失败:', error);
    }
}

/**
 * 显示技能详情模态框
 */
function showSkillModal(skill) {
    // 创建模态框
    const modal = document.createElement('div');
    modal.id = 'skillDetailModal';
    modal.className = 'fixed inset-0 bg-black/70 flex items-center justify-center z-50 modal-overlay';
    modal.innerHTML = `
        <div class="bg-slate-900 border border-terminal-border rounded-lg w-full max-w-2xl mx-4 max-h-[80vh] overflow-y-auto p-6 modal-content">
            <div class="flex items-center justify-between mb-4">
                <h2 class="text-xl font-bold text-terminal-accent">${escapeHtml(skill.name)}</h2>
                <button onclick="closeSkillModal()" class="text-gray-400 hover:text-white transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                </button>
            </div>

            <div class="text-sm text-gray-300 mb-4">${escapeHtml(skill.description)}</div>

            <div class="mb-4">
                <h3 class="text-terminal-accent font-semibold mb-2">使用场景</h3>
                <div class="text-sm text-gray-300 whitespace-pre-line">${escapeHtml(skill.usage_scenario || '-')}</div>
            </div>

            ${skill.core_strategies && skill.core_strategies.length > 0 ? `
            <div class="mb-4">
                <h3 class="text-terminal-accent font-semibold mb-2">核心策略</h3>
                <ul class="text-sm text-gray-300 list-disc list-inside space-y-1">
                    ${skill.core_strategies.map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                </ul>
            </div>
            ` : ''}

            ${skill.execution_steps && skill.execution_steps.length > 0 ? `
            <div class="mb-4">
                <h3 class="text-terminal-accent font-semibold mb-2">执行步骤</h3>
                <ol class="text-sm text-gray-300 list-decimal list-inside space-y-1">
                    ${skill.execution_steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}
                </ol>
            </div>
            ` : ''}

            ${skill.references && skill.references.length > 0 ? `
            <div class="mb-4">
                <h3 class="text-terminal-accent font-semibold mb-2">参考案例</h3>
                <div class="space-y-2">
                    ${skill.references.map(ref => `
                        <div class="bg-slate-800 p-3 rounded">
                            <div class="text-sm font-semibold text-gray-200 mb-1">${escapeHtml(ref.name)}</div>
                            <div class="text-xs text-gray-400">${escapeHtml(ref.content)}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
            ` : ''}

            <div class="text-xs text-blue-400 mt-4">[${escapeHtml(skill.source || '哈佛经典谈判术')}]</div>
        </div>
    `;

    document.body.appendChild(modal);

    // 点击外部关闭
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeSkillModal();
        }
    });
}

function closeSkillModal() {
    const modal = document.getElementById('skillDetailModal');
    if (modal) {
        modal.remove();
    }
}

// ========================================
// 设置模态框功能
// ========================================

function openSettingsModal() {
    const savedApiKey = localStorage.getItem('dealDojo_apiKey') || '';
    const savedModelName = localStorage.getItem('dealDojo_modelName') || 'google/gemini-2.0-flash-001';

    Elements.apiKeyInput.value = savedApiKey;
    Elements.modelNameInput.value = savedModelName;

    Elements.settingsModal.classList.remove('hidden');
    Elements.settingsModal.classList.add('flex');
}

function closeSettingsModal() {
    Elements.settingsModal.classList.add('hidden');
    Elements.settingsModal.classList.remove('flex');
}

async function saveSettings() {
    const apiKey = Elements.apiKeyInput.value.trim();
    const modelName = Elements.modelNameInput.value.trim();

    localStorage.setItem('dealDojo_apiKey', apiKey);
    localStorage.setItem('dealDojo_modelName', modelName);

    AppState.apiKey = apiKey;
    AppState.modelName = modelName;

    showToast('设置已保存', 'success');
    closeSettingsModal();
}

async function testApiConnection() {
    const apiKey = Elements.apiKeyInput.value.trim();
    const modelName = Elements.modelNameInput.value.trim() || 'google/gemini-2.0-flash-001';

    if (!apiKey) {
        showToast('请先输入 API Key', 'error');
        return;
    }

    try {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': window.location.origin,
                'X-Title': 'Deal Dojo Negotiation Trainer'
            },
            body: JSON.stringify({
                model: modelName,
                messages: [{ role: 'user', content: 'Hello' }],
                max_tokens: 10
            })
        });

        if (response.ok) {
            showToast('API 连接成功！', 'success');
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error?.message || `HTTP ${response.status}`);
        }
    } catch (error) {
        showToast(`连接失败: ${error.message}`, 'error');
    }
}

// ========================================
// 重置谈判
// ========================================

async function performReset() {
    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const maxRounds = config.max_rounds || config.maxRounds || 20;

    // 重新渲染视图
    renderNegotiationView(AppState.scenario);

    // 清除分析日志
    Elements.analysisLog.innerHTML = `
        <div class="text-xs text-terminal-textDim text-center py-4">
            发送消息以获取分析...
        </div>
    `;

    const startingPrice = config.startingPrice || config.starting_price || 0;

    if (scenarioType === 'value' && startingPrice > 0) {
        updatePriceMeter(startingPrice);
    }
    updateRelationshipThermometer(50);
    updateTurnCount(0);
    updateOpponentSkill(null);

    // 重置所有状态
    AppState.conversationHistory = [];
    AppState.messages = [];
    AppState.currentPrice = startingPrice;
    AppState.relationshipScore = 50;
    AppState.turnCount = 0;
    AppState.maxRounds = maxRounds;
    AppState.negotiationStatus = 'ongoing';
    AppState.statusReason = '';
    AppState.opponentActiveSkill = null;

    Elements.userInput.disabled = false;
    Elements.userInput.focus();
}

// ========================================
// 事件监听器
// ========================================

// 聊天表单提交
Elements.chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const userInput = Elements.userInput.value.trim();
    if (!userInput || AppState.isTyping) return;

    // 检查谈判是否已结束
    if (AppState.negotiationStatus !== 'ongoing') {
        showToast('谈判已结束，请查看分析报告或开始新的谈判', 'warning');
        return;
    }

    // 检查是否有 API Key
    if (!localStorage.getItem('dealDojo_apiKey') && !AppState.apiKey) {
        showToast('请先在设置中输入您的 OpenRouter API Key', 'warning');
        openSettingsModal();
        return;
    }

    // 添加用户消息
    addMessage(userInput, true);
    Elements.userInput.value = '';
    Elements.userInput.disabled = true;

    // 显示正在输入指示器
    setTyping(true);

    try {
        const response = await sendMessage(userInput);

        // 隐藏正在输入指示器
        setTyping(false);

        // 添加对手消息
        addMessage(response.opponent_reply, false, response.analysis?.why_this_skill);

        // 更新状态
        const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
        if (config.scenario_type !== 'non_value' && config.scenarioType !== 'non_value') {
            updatePriceMeter(response.new_price);
        }
        updateRelationshipThermometer(response.new_relationship_score);
        updateAnalysisLog(response.analysis);
        updateOpponentSkill(AppState.opponentActiveSkill);
        updateTurnCount(AppState.turnCount + 1);

        // 保存消息到状态
        AppState.messages.push({ user: userInput, opponent: response.opponent_reply });

        // 保存场景状态
        saveCurrentScenarioState();

        // 检查谈判状态
        if (response.negotiation_status && response.negotiation_status !== 'ongoing') {
            handleNegotiationEnd(response.negotiation_status, response.status_reason);
            return;
        }

        // 检查回合数是否超限
        const maxRounds = config.max_rounds || config.maxRounds || AppState.maxRounds || 20;
        if (AppState.turnCount >= maxRounds) {
            handleNegotiationEnd('timeout', '已达到最大回合数限制，谈判超时结束');
            return;
        }

        // 启用输入
        Elements.userInput.disabled = false;
        Elements.userInput.focus();
    } catch (error) {
        setTyping(false);
        Elements.userInput.disabled = false;
        Elements.userInput.focus();
        showToast(error.message || '发送失败，请重试', 'error');
    }
});

/**
 * 处理谈判结束
 */
function handleNegotiationEnd(status, reason) {
    AppState.negotiationStatus = status;
    AppState.statusReason = reason;

    // 禁用输入
    Elements.userInput.disabled = true;

    // 显示结束消息
    const statusText = status === 'success' ? '🎉 谈判成功！' :
                       status === 'failed' ? '❌ 谈判失败' :
                       '⏰ 谈判超时';

    const endMessageDiv = document.createElement('div');
    endMessageDiv.className = 'message-enter bg-slate-850 border-l-4 p-3 rounded-r mt-4 ' +
        (status === 'success' ? 'border-terminal-accent' : 'border-terminal-danger');
    endMessageDiv.innerHTML = `
        <p class="text-lg font-bold ${status === 'success' ? 'text-terminal-accent' : 'text-terminal-danger'}">${statusText}</p>
        <p class="text-sm text-gray-300 mt-2">${escapeHtml(reason)}</p>
        <button onclick="showAnalysisView(); generateAnalysisReport();"
                class="mt-3 bg-terminal-accent text-slate-950 px-4 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors">
            查看分析报告
        </button>
    `;
    Elements.chatMessages.appendChild(endMessageDiv);
    scrollToBottom();

    // 保存场景状态
    saveCurrentScenarioState();

    showToast(`${statusText} - ${reason}`, status === 'success' ? 'success' : 'error');
}

// 新建场景按钮
Elements.newScenarioBtn.addEventListener('click', () => {
    openScenarioModal();
});

// AI 随机生成场景按钮
document.getElementById('randomScenarioBtn')?.addEventListener('click', () => {
    generateRandomScenario();
});

// 结束谈判按钮
Elements.endNegotiationBtn.addEventListener('click', () => {
    showAnalysisView();
    generateAnalysisReport();
});

// 设置按钮
Elements.settingsBtn.addEventListener('click', openSettingsModal);
Elements.closeSettingsBtn.addEventListener('click', closeSettingsModal);
Elements.saveSettingsBtn.addEventListener('click', saveSettings);
Elements.testApiBtn.addEventListener('click', testApiConnection);

// 场景模态框按钮
Elements.saveScenarioBtn.addEventListener('click', saveNewScenario);
Elements.cancelScenarioBtn.addEventListener('click', closeScenarioModal);
document.getElementById('closeScenarioBtn').addEventListener('click', closeScenarioModal);

// 返回场景选择按钮
Elements.backToScenariosBtn.addEventListener('click', () => {
    // 保存当前场景状态
    saveCurrentScenarioState();
    showView('scenarios');
    renderScenarioCards();
});

// 点击模态框外部关闭
Elements.settingsModal.addEventListener('click', (e) => {
    if (e.target === Elements.settingsModal) {
        closeSettingsModal();
    }
});

Elements.scenarioModal.addEventListener('click', (e) => {
    if (e.target === Elements.scenarioModal) {
        closeScenarioModal();
    }
});

// ESC 键关闭模态框
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modals = ['settingsModal', 'scenarioModal'];
        modals.forEach(modalId => {
            const modal = document.getElementById(modalId);
            if (modal && !modal.classList.contains('hidden')) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        });
    }
});

// ========================================
// 页面加载时初始化
// ========================================

async function initialize() {
    // 加载场景列表
    await loadScenarios();

    // 加载保存的场景状态
    loadSavedScenarioStates();

    // 检查是否有保存的 API Key
    const savedApiKey = localStorage.getItem('dealDojo_apiKey');
    if (savedApiKey) {
        AppState.apiKey = savedApiKey;
    }

    const savedModelName = localStorage.getItem('dealDojo_modelName');
    if (savedModelName) {
        AppState.modelName = savedModelName;
    }

    // 渲染场景卡片
    renderScenarioCards();

    // 显示场景选择视图
    showView('scenarios');

    // 加载技能参考
    updateSkillsReference();

    // 更新技能参考到谈判视图的面板
    updateSkillsReference2();
}

/**
 * 更新谈判视图中的技能参考面板
 */
async function updateSkillsReference2() {
    try {
        const response = await fetch('/api/skills');
        if (response.ok) {
            const data = await response.json();
            const skillsRef2 = document.getElementById('skillsReference2');
            if (data.skills && data.skills.length > 0 && skillsRef2) {
                skillsRef2.innerHTML = data.skills.map(skill => `
                    <div class="skill-card bg-slate-850 border border-slate-700 rounded p-3 mb-3">
                        <div class="text-terminal-accent font-semibold mb-1">${escapeHtml(skill.name)}</div>
                        <div class="text-xs text-gray-400 mb-2">${escapeHtml(skill.description || '')}</div>
                        <div class="text-xs text-terminal-textDim mt-2">
                            <strong>使用场景：</strong> ${escapeHtml(skill.usage_scenario || '-')}
                        </div>
                    </div>
                `).join('');
            }
        }
    } catch (error) {
        console.error('加载技能失败:', error);
    }
}

// 启动应用
document.addEventListener('DOMContentLoaded', initialize);
