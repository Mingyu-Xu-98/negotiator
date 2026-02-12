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
    apiProvider: 'siliconflow', // 'siliconflow' or 'openrouter'
    modelName: '', // Empty means use server default
    conversationHistory: [],
    opponentActiveSkill: null,
    currentView: 'scenarios', // negotiation, scenarios, analysis
    customScenarios: [],
    negotiationStatus: 'ongoing', // ongoing, success, failed, timeout
    statusReason: '',
    // Server API config
    serverConfig: {
        siliconflow: { available: false, default_model: '' },
        openrouter: { available: false, default_model: '' },
        default_provider: 'siliconflow'
    },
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
11. **MAINTAIN CONSISTENCY**: Your character, attitude, and previous statements must remain consistent throughout the negotiation
12. **CRITICAL - Conversation Continuity:**
   - Your previous messages in the conversation history are YOUR words as the opponent. You MUST maintain consistency with what you already said.
   - If you previously agreed to a deal, proposed a price, or made any commitment, you MUST honor it in subsequent rounds. NEVER contradict or ignore your own previous statements.
   - Look for [DEAL REACHED] or [NEGOTIATION FAILED] markers in your previous messages — if present, the negotiation has already concluded. Set negotiation_status accordingly and do not revert to "ongoing".
   - If you already stated a final position or closing remarks, do not suddenly revert to earlier negotiation conditions.`;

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
 * 构建 AI 请求的消息体（供流式和非流式共用）
 */
function buildAIMessages(userMessage) {
    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const successCriteria = config.success_criteria || config.successCriteria || '';
    const maxRounds = config.max_rounds || config.maxRounds || AppState.maxRounds || 20;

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

    if (AppState.negotiationStatus !== 'ongoing') {
        scenarioContext += `
⚠️ NEGOTIATION ALREADY ENDED: Status="${AppState.negotiationStatus}". Reason: ${AppState.statusReason}. DO NOT revert to earlier conditions.`;
    }

    if (AppState.turnCount + 1 >= maxRounds) {
        scenarioContext += `
⚠️ WARNING: This is the LAST round! If no agreement is reached, the negotiation will END as TIMEOUT/FAILED.`;
    }

    return [
        { role: 'system', content: SYSTEM_PROMPT },
        ...AppState.conversationHistory.slice(-10),
        {
            role: 'user',
            content: `${scenarioContext}\n\nUser says: "${userMessage}"\n\nRespond with valid JSON only.`
        }
    ];
}

/**
 * 尝试修复截断/不完整的 JSON 字符串并解析
 * 当 AI 因 max_tokens 限制或格式问题返回不完整 JSON 时使用
 */
function tryFixAndParseJSON(content) {
    // 策略1：尝试补全未闭合的括号
    let fixed = content;
    const inString = (() => {
        let s = false, esc = false;
        for (const c of fixed) {
            if (esc) { esc = false; continue; }
            if (c === '\\') { esc = true; continue; }
            if (c === '"') s = !s;
        }
        return s;
    })();
    if (inString) fixed += '"';
    const openBraces = (fixed.match(/\{/g) || []).length - (fixed.match(/\}/g) || []).length;
    const openBrackets = (fixed.match(/\[/g) || []).length - (fixed.match(/\]/g) || []).length;
    fixed += ']'.repeat(Math.max(0, openBrackets));
    fixed += '}'.repeat(Math.max(0, openBraces));

    try {
        return JSON.parse(fixed);
    } catch {
        // 策略2：用正则提取各个关键字段，构造最小可用对象
        const replyMatch = content.match(/"reply_text"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)(?:"|$)/);
        const priceMatch = content.match(/"deal_price_counter"\s*:\s*(\d+)/);
        const moodMatch = content.match(/"mood_score_change"\s*:\s*(-?\d+)/);
        const statusMatch = content.match(/"negotiation_status"\s*:\s*"(ongoing|success|failed)"/);
        const skillMatch = content.match(/"opponent_active_skill"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)"/);
        const feedbackMatch = content.match(/"feedback"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)(?:"|$)/);
        const citationMatch = content.match(/"skill_citation"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)(?:"|$)/);
        const reasoningMatch = content.match(/"reasoning"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)(?:"|$)/);
        const statusReasonMatch = content.match(/"status_reason"\s*:\s*"((?:[^"\\]|\\[\s\S])*?)(?:"|$)/);

        if (replyMatch) {
            let replyText;
            try { replyText = JSON.parse('"' + replyMatch[1] + '"'); }
            catch { replyText = replyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"'); }

            console.warn('[parseAIResponse] JSON 修复失败，使用正则提取的字段构建结果');
            return {
                reply_text: replyText,
                deal_price_counter: priceMatch ? parseInt(priceMatch[1]) : undefined,
                mood_score_change: moodMatch ? parseInt(moodMatch[1]) : 0,
                negotiation_status: statusMatch ? statusMatch[1] : 'ongoing',
                opponent_active_skill: skillMatch ? skillMatch[1] : undefined,
                status_reason: statusReasonMatch ? statusReasonMatch[1] : '',
                mentor_analysis: {
                    feedback: feedbackMatch ? feedbackMatch[1] : '',
                    skill_citation: citationMatch ? citationMatch[1] : '',
                    reasoning: reasoningMatch ? reasoningMatch[1] : ''
                }
            };
        }

        // 两种策略都失败，抛出原始错误
        throw new Error('无法解析 AI 返回的 JSON');
    }
}

/**
 * 解析 AI 返回的完整 JSON 内容并更新状态
 */
function parseAIResponse(fullContent, userMessage) {
    const cleanedContent = fullContent.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```json\n?|\n?```/g, '').trim();

    let result;
    try {
        result = JSON.parse(cleanedContent);
    } catch (e) {
        // JSON 解析失败时，尝试修复截断的 JSON
        result = tryFixAndParseJSON(cleanedContent);
    }

    // 存储自然语言 + 状态标注（而非原始JSON），让AI能理解自己上轮说了什么
    const statusLabel = result.negotiation_status === 'success' ? '\n[DEAL REACHED - 谈判成功]'
        : result.negotiation_status === 'failed' ? '\n[NEGOTIATION FAILED - 谈判破裂]'
        : '';
    const priceInfo = result.deal_price_counter ? `\n[当前报价: ${result.deal_price_counter}]` : '';
    const skillInfo = result.opponent_active_skill ? `\n[使用策略: ${result.opponent_active_skill}]` : '';

    AppState.conversationHistory.push({ role: 'user', content: userMessage });
    AppState.conversationHistory.push({
        role: 'assistant',
        content: (result.reply_text || "我需要更多信息。") + priceInfo + skillInfo + statusLabel,
        _metadata: {
            deal_price_counter: result.deal_price_counter,
            mood_score_change: result.mood_score_change,
            negotiation_status: result.negotiation_status,
            opponent_active_skill: result.opponent_active_skill,
            status_reason: result.status_reason
        }
    });

    if (result.opponent_active_skill) {
        AppState.opponentActiveSkill = result.opponent_active_skill;
    }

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
}

/**
 * 在对手消息气泡中创建空消息，用于流式填充
 */
function addStreamingMessage() {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'message-enter';
    messageDiv.innerHTML = `
        <div class="flex gap-3">
            <div class="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center shrink-0">
                <span class="text-xs text-terminal-text">${getOpponentInitial()}</span>
            </div>
            <div class="bg-slate-850 border border-slate-700 px-4 py-2 rounded max-w-[80%]">
                <p class="text-sm text-gray-200 streaming-text"><span class="streaming-cursor">▌</span></p>
            </div>
        </div>
    `;
    Elements.chatMessages.appendChild(messageDiv);
    scrollToBottom();
    return messageDiv;
}

/**
 * 从流式 JSON 文本中提取 reply_text 并实时显示
 * 当 JSON 还不完整时，尝试提取已有的 reply_text 部分
 * GLM 输出可能带 ```json 代码块标记，需要先清除
 */
function extractReplyTextFromPartial(text) {
    // 先清除 markdown 代码块标记
    let cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '');

    // 尝试匹配 "reply_text": "..." 中已有的内容（支持未闭合的字符串）
    const match = cleaned.match(/"reply_text"\s*:\s*"((?:[^"\\]|\\[\s\S])*)(?:"|$)/);
    if (match) {
        try {
            // 尝试用 JSON.parse 处理转义字符
            return JSON.parse('"' + match[1] + '"');
        } catch {
            // 如果转义不完整（流式中间态），做简单替换
            return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        }
    }
    return null;
}

/**
 * 调用后端 AI 流式接口获取 AI 回应（SSE 流式输出）
 * GLM-4.7 模型会先输出 reasoning_content（思维链推理），再输出 content（JSON结果）
 * 推理阶段显示"对手正在思考"动画，JSON 阶段实时提取 reply_text 逐字显示
 */
async function callAIAPIStream(userMessage) {
    const messages = buildAIMessages(userMessage);

    const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            messages: messages,
            temperature: 0.7,
            max_tokens: 32000
        })
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `API 错误: ${response.status}`);
    }

    // 隐藏 typing 指示器，显示流式消息气泡
    setTyping(false);
    const streamDiv = addStreamingMessage();
    const textEl = streamDiv.querySelector('.streaming-text');

    let fullContent = '';       // 只收集 content（真正的 JSON 输出）
    let isThinking = true;      // 是否还在推理阶段
    let lastDisplayedReply = '';
    let thinkingDots = 0;
    let thinkingTimer = null;

    // 推理阶段的"思考中"动画
    function startThinkingAnimation() {
        textEl.innerHTML = `<span class="text-terminal-textDim">对手正在思考<span class="thinking-dots">...</span></span><span class="streaming-cursor">▌</span>`;
        thinkingTimer = setInterval(() => {
            thinkingDots = (thinkingDots + 1) % 4;
            const dots = '.'.repeat(thinkingDots || 1);
            const dotsEl = textEl.querySelector('.thinking-dots');
            if (dotsEl) dotsEl.textContent = dots;
        }, 400);
    }

    function stopThinkingAnimation() {
        if (thinkingTimer) {
            clearInterval(thinkingTimer);
            thinkingTimer = null;
        }
    }

    startThinkingAnimation();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // 保留未完成的行

            for (const line of lines) {
                if (!line.startsWith('data: ')) continue;
                const dataStr = line.slice(6).trim();
                if (dataStr === '[DONE]') continue;

                try {
                    const data = JSON.parse(dataStr);
                    if (data.error) throw new Error(data.error);

                    if (data.content) {
                        // 收到正式 content，说明推理阶段结束
                        if (isThinking) {
                            isThinking = false;
                            stopThinkingAnimation();
                            textEl.innerHTML = `<span class="streaming-cursor">▌</span>`;
                        }

                        fullContent += data.content;

                        // 实时提取 reply_text 并显示
                        const replyText = extractReplyTextFromPartial(fullContent);
                        if (replyText && replyText !== lastDisplayedReply) {
                            lastDisplayedReply = replyText;
                            textEl.innerHTML = `<span>${escapeHtml(replyText)}</span><span class="streaming-cursor">▌</span>`;
                            scrollToBottom();
                        }
                    }
                    // data.reasoning 是推理过程，保持"思考中"动画即可，不做额外处理

                } catch (e) {
                    if (e.message && (e.message.startsWith('API error') || e.message.startsWith('Request failed'))) {
                        throw e;
                    }
                    // 忽略解析错误，继续读取
                }
            }
        }
    } finally {
        stopThinkingAnimation();
        reader.releaseLock();
    }

    if (!fullContent) {
        streamDiv.remove();
        throw new Error('AI 返回为空，请重试');
    }

    // 解析完整 JSON
    try {
        const result = parseAIResponse(fullContent, userMessage);

        // 更新气泡内容为最终文本（移除光标）
        const showSkill = result.analysis?.why_this_skill;
        textEl.innerHTML = `<span>${escapeHtml(result.opponent_reply)}</span>${showSkill ? `<span class="text-xs text-terminal-accent mt-1 block">AI正在使用: ${escapeHtml(showSkill)}</span>` : ''}`;

        return result;
    } catch (parseError) {
        // 解析失败时，在气泡中显示原始回复文本（如果提取到了的话）
        if (lastDisplayedReply) {
            textEl.innerHTML = `<span>${escapeHtml(lastDisplayedReply)}</span>`;
        } else {
            streamDiv.remove();
        }
        console.error('JSON 解析错误:', fullContent, parseError);
        throw new Error('AI 返回的数据格式不正确，请重试。');
    }
}

/**
 * 调用后端 AI 代理 API 获取 AI 回应（非流式，供分析和场景生成使用）
 */
async function callAIAPI(userMessage) {
    const messages = buildAIMessages(userMessage);

    const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            messages: messages,
            temperature: 0.7,
            max_tokens: 32000
        })
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `API 错误: ${response.status}`);
    }

    const data = await response.json();
    if (data.error) throw new Error(data.error);

    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI 返回为空，请重试');

    try {
        return parseAIResponse(content, userMessage);
    } catch (parseError) {
        console.error('JSON 解析错误:', content, parseError);
        throw new Error('AI 返回的数据格式不正确，请重试。');
    }
}

// 保持向后兼容的别名
const callOpenRouterAPI = callAIAPI;

/**
 * 发送用户消息并获取对手回复（使用流式接口）
 */
async function sendMessage(userInput) {
    try {
        return await callAIAPIStream(userInput);
    } catch (error) {
        console.error('AI API 错误:', error);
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

    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const isValueType = scenarioType === 'value';
    const startingPrice = config.startingPrice || config.starting_price || 0;
    const targetPrice = config.targetPrice || config.target_price || 0;
    const goalDescription = config.goal_description || config.goalDescription || '';
    const successCriteria = config.success_criteria || config.successCriteria || '';
    const currency = config.currency || '¥';

    // 显示加载状态
    Elements.analysisResult.innerHTML = `
        <div class="flex items-center justify-center p-8">
            <div class="animate-pulse text-terminal-accent">
                <div class="text-center">
                    <div class="text-2xl mb-2">🔍</div>
                    <div>AI 正在根据哈佛谈判术分析您的谈判表现...</div>
                </div>
            </div>
        </div>
    `;
    Elements.analysisStrengths.innerHTML = '<div class="text-sm text-terminal-textDim animate-pulse">分析中...</div>';
    Elements.analysisWeaknesses.innerHTML = '<div class="text-sm text-terminal-textDim animate-pulse">分析中...</div>';
    Elements.analysisRecommendations.innerHTML = '<div class="text-sm text-terminal-textDim animate-pulse">分析中...</div>';
    Elements.analysisSkillsUsed.innerHTML = '<div class="text-sm text-terminal-textDim animate-pulse">分析中...</div>';

    // 准备完整对话历史
    const conversationData = AppState.conversationHistory.map((msg, idx) => {
        if (msg.role === 'user') {
            return { role: '用户', round: Math.floor(idx/2) + 1, content: msg.content };
        } else {
            // 优先从 _metadata 获取结构化数据，兼容旧格式 JSON.parse
            let price, moodChange, content;
            if (msg._metadata) {
                price = msg._metadata.deal_price_counter;
                moodChange = msg._metadata.mood_score_change;
                content = msg.content;
            } else {
                try {
                    const parsed = JSON.parse(msg.content);
                    price = parsed.deal_price_counter;
                    moodChange = parsed.mood_score_change;
                    content = parsed.reply_text || parsed.opponent_message || msg.content;
                } catch {
                    content = msg.content;
                }
            }
            return {
                role: '对手',
                round: Math.floor(idx/2) + 1,
                content,
                price,
                mood_change: moodChange
            };
        }
    });

    // 构建简洁的对话文本
    const conversationText = conversationData.map(d =>
        `【第${d.round}轮-${d.role}】${d.content}${d.price ? ` (报价: ${currency}${d.price})` : ''}`
    ).join('\n\n');

    // 直接构建完整的分析数据包，交给 AI 分析
    const analysisPrompt = `你是一位资深谈判教练，精通《哈佛谈判术》(Getting to Yes) 的核心原则。请基于以下完整数据，对这次谈判进行专业分析。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 【场景信息】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
场景名称：${config.name || '谈判场景'}
场景类型：${isValueType ? '💰 价值型谈判（以价格/数字为目标）' : '🤝 利益型谈判（以达成共识为目标）'}
场景背景：${config.context || '无'}
对手信息：${config.opponentName || config.opponent_name || '对手'} - ${config.opponentRole || config.opponent_role || ''}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🎯 【谈判目标与结果】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${isValueType ? `
用户角色：${targetPrice < startingPrice ? '买家（希望压低价格）' : '卖家（希望提高价格）'}
起始价格：${currency}${startingPrice.toLocaleString()}
目标价格：${currency}${targetPrice.toLocaleString()}
BATNA（最佳替代方案）：${currency}${(config.batna || 0).toLocaleString()}
最终价格：${currency}${AppState.currentPrice.toLocaleString()}
目标描述：${goalDescription || '达成目标价格'}
` : `
谈判目标：${goalDescription || '达成双方都满意的协议'}
成功标准：${successCriteria || '找到创造性的双赢解决方案'}
`}
谈判状态：${AppState.negotiationStatus === 'success' ? '✅ 达成协议' : AppState.negotiationStatus === 'failed' ? '❌ 谈判破裂' : AppState.negotiationStatus === 'ongoing' ? '⏳ 进行中' : '⏰ 超时'}
结束原因：${AppState.statusReason || '未说明'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 【谈判数据】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
关系分数：${AppState.relationshipScore}/100
谈判回合：${AppState.turnCount} 轮
最大回合：${AppState.maxRounds || 20} 轮

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
💬 【完整对话记录】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${conversationText || '（无对话记录）'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📚 【分析要求 - 基于哈佛谈判术】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

请根据以上数据，结合哈佛谈判术的四大原则进行分析：
1. 把人和问题分开 - 用户是否对事不对人？是否控制了情绪？
2. 关注利益而非立场 - 用户是否探索了对方的真正需求？是否只坚持自己的立场？
3. 创造双赢选项 - 用户是否尝试扩大蛋糕？是否提出创造性方案？
4. 坚持客观标准 - 用户是否使用市场价、行业惯例等客观依据？

同时评估：
- BATNA运用：用户是否提及或利用了自己的替代方案？
- 谈判技巧：检测用户使用了哪些谈判技巧
- 关键转折点：谈判中的重要时刻

请严格以JSON格式返回分析结果：
{
    "is_success": true或false,
    "result_summary": "一句话总结谈判结果",
    "overall_score": 0-100的综合评分,
    "harvard_principles": {
        "separate_people_problem": {
            "score": 0-100,
            "comment": "具体评价"
        },
        "focus_on_interests": {
            "score": 0-100,
            "comment": "具体评价"
        },
        "create_options": {
            "score": 0-100,
            "comment": "具体评价"
        },
        "use_objective_criteria": {
            "score": 0-100,
            "comment": "具体评价"
        },
        "batna_usage": {
            "score": 0-100,
            "comment": "具体评价"
        }
    },
    "strengths": ["做得好的点1", "做得好的点2"],
    "weaknesses": ["需要改进的点1", "需要改进的点2"],
    "recommendations": ["具体建议1", "具体建议2", "具体建议3"],
    "skills_detected": ["使用的技巧1", "使用的技巧2"],
    "key_moments": ["关键时刻分析1", "关键时刻分析2"],
    "relationship_comment": "对谈判关系的评价"
}`;

    try {
        // 使用后端代理 API（API 由服务器统一管理）
        // 分析报告内容较长，模型思考时间可能较久，设置 3 分钟超时
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 180000);

        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                messages: [
                    { role: 'system', content: '你是专业的谈判教练，精通哈佛谈判术。请仔细分析对话内容，给出客观、专业的评价。必须返回有效的JSON格式。' },
                    { role: 'user', content: analysisPrompt }
                ],
                temperature: 0.7,
                max_tokens: 32000
            }),
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            const errMsg = errorData.error?.message || errorData.error || `API 错误: ${response.status}`;
            throw new Error(typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg));
        }

        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (!content) {
            throw new Error('AI 返回内容为空');
        }
        console.log('[分析报告] AI 原始返回长度:', content.length);
        const cleanedContent = content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```json\n?|\n?```/g, '').trim();
        const aiAnalysis = JSON.parse(cleanedContent);

        // 直接使用 AI 的分析结果
        const analysis = {
            is_success: aiAnalysis.is_success,
            result_summary: aiAnalysis.result_summary || '分析完成',
            overall_score: aiAnalysis.overall_score || 50,
            harvard_principles: aiAnalysis.harvard_principles || null,
            strengths: aiAnalysis.strengths || [],
            weaknesses: aiAnalysis.weaknesses || [],
            recommendations: aiAnalysis.recommendations || [],
            skills_detected: aiAnalysis.skills_detected || [],
            key_moments: aiAnalysis.key_moments || [],
            relationship_comment: aiAnalysis.relationship_comment || '',
            // 原始数据供展示
            final_price: AppState.currentPrice,
            target_price: targetPrice,
            starting_price: startingPrice,
            batna: config.batna || 0,
            relationship_score: AppState.relationshipScore,
            turn_count: AppState.turnCount,
            is_value_type: isValueType,
            currency: currency,
            goal_description: goalDescription,
            success_criteria: successCriteria,
            negotiation_status: AppState.negotiationStatus,
            status_reason: AppState.statusReason
        };

        renderAnalysisReportNew(analysis);

    } catch (error) {
        console.error('AI 分析失败:', error);
        showToast(`AI 分析失败: ${error.message}`, 'error');

        // 回退到基础分析
        const fallbackAnalysis = {
            is_success: AppState.negotiationStatus === 'success',
            result_summary: '（AI分析不可用，显示基础数据）',
            overall_score: AppState.relationshipScore,
            harvard_principles: null,
            strengths: AppState.relationshipScore >= 60 ? ['保持了良好的谈判关系'] : [],
            weaknesses: AppState.relationshipScore < 40 ? ['关系紧张'] : [],
            recommendations: ['AI 分析暂时不可用，请稍后重试'],
            skills_detected: [],
            key_moments: [],
            relationship_comment: '',
            final_price: AppState.currentPrice,
            target_price: targetPrice,
            starting_price: startingPrice,
            batna: config.batna || 0,
            relationship_score: AppState.relationshipScore,
            turn_count: AppState.turnCount,
            is_value_type: isValueType,
            currency: currency,
            goal_description: goalDescription,
            success_criteria: successCriteria,
            negotiation_status: AppState.negotiationStatus,
            status_reason: AppState.statusReason
        };
        renderAnalysisReportNew(fallbackAnalysis);
    }
}

/**
 * 新版分析报告渲染 - 完全基于 AI 分析结果
 */
function renderAnalysisReportNew(analysis) {
    const {
        is_success, result_summary, overall_score, harvard_principles,
        strengths, weaknesses, recommendations, skills_detected, key_moments,
        relationship_comment, final_price, target_price, starting_price, batna,
        relationship_score, turn_count, is_value_type, currency,
        goal_description, success_criteria, negotiation_status, status_reason
    } = analysis;

    // 结果状态样式
    const isSuccess = is_success || negotiation_status === 'success';
    const resultClass = isSuccess ? 'bg-green-900/50 border-green-500' : 'bg-red-900/50 border-red-500';
    const resultIcon = isSuccess ? '✅' : '❌';
    const resultText = isSuccess ? '谈判成功' : '未达成目标';

    // 评分颜色
    const getScoreColor = (score) => {
        if (score >= 80) return 'text-green-400';
        if (score >= 60) return 'text-yellow-400';
        if (score >= 40) return 'text-orange-400';
        return 'text-red-400';
    };

    const getScoreLabel = (score) => {
        if (score >= 90) return '优秀';
        if (score >= 80) return '良好';
        if (score >= 70) return '中等';
        if (score >= 60) return '及格';
        if (score >= 40) return '需改进';
        return '较差';
    };

    // 构建主结果区域
    let html = `
        <!-- 结果概览 -->
        <div class="mb-6">
            <div class="flex items-center gap-4 p-4 ${resultClass} border rounded-lg">
                <span class="text-4xl">${resultIcon}</span>
                <div class="flex-1">
                    <div class="text-xl font-bold text-white">${resultText}</div>
                    <div class="text-sm text-gray-300 mt-1">${escapeHtml(result_summary)}</div>
                    ${status_reason ? `<div class="text-xs text-gray-400 mt-1">原因：${escapeHtml(status_reason)}</div>` : ''}
                </div>
                <div class="text-center">
                    <div class="text-4xl font-bold ${getScoreColor(overall_score)}">${overall_score}</div>
                    <div class="text-xs text-terminal-textDim">${getScoreLabel(overall_score)}</div>
                </div>
            </div>
        </div>

        <!-- 数据指标 -->
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
    `;

    if (is_value_type) {
        const isBuyer = target_price < starting_price;
        const priceSuccess = isBuyer ? (final_price <= target_price) : (final_price >= target_price);
        html += `
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                <div class="text-terminal-textDim text-xs mb-1">最终价格</div>
                <div class="text-xl font-bold ${priceSuccess ? 'text-green-400' : 'text-red-400'}">${currency}${final_price.toLocaleString()}</div>
                <div class="text-xs text-gray-500">目标: ${currency}${target_price.toLocaleString()}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                <div class="text-terminal-textDim text-xs mb-1">起始价格</div>
                <div class="text-lg font-bold text-gray-300">${currency}${starting_price.toLocaleString()}</div>
                <div class="text-xs text-gray-500">BATNA: ${currency}${batna.toLocaleString()}</div>
            </div>
        `;
    } else {
        html += `
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 col-span-2">
                <div class="text-terminal-textDim text-xs mb-1">谈判目标</div>
                <div class="text-sm text-gray-300">${escapeHtml(goal_description || '达成共识')}</div>
                <div class="text-xs text-gray-500 mt-1">成功标准: ${escapeHtml(success_criteria || '双赢方案')}</div>
            </div>
        `;
    }

    html += `
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                <div class="text-terminal-textDim text-xs mb-1">关系分数</div>
                <div class="text-xl font-bold ${getScoreColor(relationship_score)}">${relationship_score}</div>
                <div class="text-xs text-gray-500">${relationship_score >= 60 ? '关系良好' : relationship_score >= 40 ? '关系一般' : '关系紧张'}</div>
            </div>
            <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                <div class="text-terminal-textDim text-xs mb-1">谈判回合</div>
                <div class="text-xl font-bold text-gray-300">${turn_count}</div>
                <div class="text-xs text-gray-500">轮对话</div>
            </div>
        </div>
    `;

    // 哈佛谈判术评估
    if (harvard_principles) {
        html += `
        <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
            <h3 class="text-terminal-accent font-bold mb-4 flex items-center gap-2">
                <span>📚</span> 哈佛谈判术评估
            </h3>
            <div class="space-y-4">
        `;

        const principles = [
            { key: 'separate_people_problem', name: '把人和问题分开', icon: '👤' },
            { key: 'focus_on_interests', name: '关注利益而非立场', icon: '🎯' },
            { key: 'create_options', name: '创造双赢选项', icon: '💡' },
            { key: 'use_objective_criteria', name: '坚持客观标准', icon: '📊' },
            { key: 'batna_usage', name: 'BATNA 运用', icon: '🔄' }
        ];

        for (const p of principles) {
            const data = harvard_principles[p.key];
            if (data) {
                const score = data.score || 0;
                html += `
                <div class="flex items-start gap-3">
                    <span class="text-lg">${p.icon}</span>
                    <div class="flex-1">
                        <div class="flex items-center justify-between mb-1">
                            <span class="text-sm font-medium text-gray-200">${p.name}</span>
                            <span class="text-sm font-bold ${getScoreColor(score)}">${score}分</span>
                        </div>
                        <div class="w-full bg-slate-700 rounded-full h-2 mb-2">
                            <div class="h-2 rounded-full ${score >= 70 ? 'bg-green-500' : score >= 50 ? 'bg-yellow-500' : 'bg-red-500'}" style="width: ${score}%"></div>
                        </div>
                        <p class="text-xs text-gray-400">${escapeHtml(data.comment || '')}</p>
                    </div>
                </div>
                `;
            }
        }

        html += `
            </div>
        </div>
        `;
    }

    // 关键时刻分析
    if (key_moments && key_moments.length > 0) {
        html += `
        <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
            <h3 class="text-terminal-accent font-bold mb-3 flex items-center gap-2">
                <span>⚡</span> 关键时刻分析
            </h3>
            <div class="space-y-2">
                ${key_moments.map(m => `
                    <div class="flex items-start gap-2 text-sm">
                        <span class="text-yellow-400 mt-0.5">→</span>
                        <span class="text-gray-300">${escapeHtml(m)}</span>
                    </div>
                `).join('')}
            </div>
        </div>
        `;
    }

    // 关系评价
    if (relationship_comment) {
        html += `
        <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
            <h3 class="text-terminal-accent font-bold mb-2 flex items-center gap-2">
                <span>🤝</span> 关系评估
            </h3>
            <p class="text-sm text-gray-300">${escapeHtml(relationship_comment)}</p>
        </div>
        `;
    }

    Elements.analysisResult.innerHTML = html;

    // 优势
    if (strengths && strengths.length > 0) {
        Elements.analysisStrengths.innerHTML = strengths.map(s =>
            `<div class="flex items-start gap-2 text-sm mb-2">
                <span class="text-green-400 mt-0.5">✓</span>
                <span class="text-gray-300">${escapeHtml(s)}</span>
            </div>`
        ).join('');
    } else {
        Elements.analysisStrengths.innerHTML = '<div class="text-sm text-terminal-textDim">暂无</div>';
    }

    // 问题
    if (weaknesses && weaknesses.length > 0) {
        Elements.analysisWeaknesses.innerHTML = weaknesses.map(s =>
            `<div class="flex items-start gap-2 text-sm mb-2">
                <span class="text-red-400 mt-0.5">!</span>
                <span class="text-gray-300">${escapeHtml(s)}</span>
            </div>`
        ).join('');
    } else {
        Elements.analysisWeaknesses.innerHTML = '<div class="text-sm text-terminal-textDim">暂无</div>';
    }

    // 建议
    if (recommendations && recommendations.length > 0) {
        Elements.analysisRecommendations.innerHTML = recommendations.map((s, i) =>
            `<div class="text-sm text-gray-300 mb-2">
                <span class="text-terminal-accent mr-1">${i + 1}.</span>${escapeHtml(s)}
            </div>`
        ).join('');
    } else {
        Elements.analysisRecommendations.innerHTML = '<div class="text-sm text-terminal-textDim">暂无</div>';
    }

    // 使用的技巧
    if (skills_detected && skills_detected.length > 0) {
        Elements.analysisSkillsUsed.innerHTML = skills_detected.map(s =>
            `<span class="inline-block bg-slate-800 text-terminal-accent px-2 py-1 rounded text-xs mr-2 mb-1">${escapeHtml(s)}</span>`
        ).join('');
    } else {
        Elements.analysisSkillsUsed.innerHTML = '<span class="text-xs text-terminal-textDim">未检测到具体技巧</span>';
    }
}

/**
 * 增强版分析报告渲染（包含哈佛谈判术分析）
 */
function renderAnalysisReportEnhanced(analysis) {
    const { result, result_color, result_description, final_price, target_price, batna,
          price_difference, relationship_score, turn_count, strengths, weaknesses,
          recommendations, skills_used, harvard_analysis, overall_score, key_moments,
          relationship_assessment, is_value_type, goal_description, success_criteria,
          success_explanation } = analysis;

    const config = ScenarioConfig[AppState.scenario] || AppState.scenarios[AppState.scenario] || {};
    const currency = config.currency || '¥';

    // 结果状态
    let resultClass, resultIcon, scoreColor;
    if (result === '成功') {
        resultClass = 'bg-green-900/50 border-green-500';
        resultIcon = '✓';
        scoreColor = 'text-green-400';
    } else if (result === '部分成功') {
        resultClass = 'bg-yellow-900/50 border-yellow-500';
        resultIcon = '◐';
        scoreColor = 'text-yellow-400';
    } else {
        resultClass = 'bg-red-900/50 border-red-500';
        resultIcon = '✗';
        scoreColor = 'text-red-400';
    }

    // 综合评分颜色
    const getScoreColor = (score) => {
        if (score >= 80) return 'text-green-400';
        if (score >= 60) return 'text-yellow-400';
        return 'text-red-400';
    };

    // 构建主结果区域
    let mainResultHtml = `
        <div class="mb-6">
            <div class="flex items-center gap-4 p-4 ${resultClass} border rounded-lg">
                <span class="text-3xl">${resultIcon}</span>
                <div class="flex-1">
                    <div class="text-lg font-bold text-white">${escapeHtml(result)}</div>
                    <div class="text-sm text-gray-300 mt-1">${escapeHtml(result_description)}</div>
                </div>
                ${overall_score ? `
                <div class="text-center">
                    <div class="text-3xl font-bold ${getScoreColor(overall_score)}">${overall_score}</div>
                    <div class="text-xs text-terminal-textDim">综合评分</div>
                </div>
                ` : ''}
            </div>
            ${success_explanation ? `
            <div class="mt-2 p-3 bg-slate-800 rounded text-xs text-gray-400">
                <span class="text-terminal-textDim">📊 判定依据：</span>${escapeHtml(success_explanation)}
            </div>
            ` : ''}
        </div>
    `;

    // 数据指标区域 - 根据场景类型显示不同内容
    if (is_value_type) {
        mainResultHtml += `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">最终价格</div>
                    <div class="text-xl font-bold text-terminal-accent">${currency}${final_price.toLocaleString()}</div>
                </div>
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">目标价格</div>
                    <div class="text-lg font-bold text-gray-300">${currency}${target_price.toLocaleString()}</div>
                </div>
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">关系分数</div>
                    <div class="text-xl font-bold ${relationship_score > 60 ? 'text-green-400' : relationship_score < 40 ? 'text-red-400' : 'text-gray-300'}">${relationship_score}</div>
                </div>
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">谈判回合</div>
                    <div class="text-xl font-bold text-gray-300">${turn_count}</div>
                </div>
            </div>
        `;
    } else {
        mainResultHtml += `
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3">
                    <div class="text-terminal-textDim text-xs mb-1">谈判目标</div>
                    <div class="text-sm text-gray-300">${escapeHtml(goal_description || '达成共识')}</div>
                </div>
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">关系分数</div>
                    <div class="text-xl font-bold ${relationship_score > 60 ? 'text-green-400' : relationship_score < 40 ? 'text-red-400' : 'text-gray-300'}">${relationship_score}</div>
                </div>
                <div class="bg-slate-900 border border-slate-700 rounded-lg p-3 text-center">
                    <div class="text-terminal-textDim text-xs mb-1">谈判回合</div>
                    <div class="text-xl font-bold text-gray-300">${turn_count}</div>
                </div>
            </div>
        `;
    }

    // 哈佛谈判术分析
    if (harvard_analysis) {
        mainResultHtml += `
            <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
                <h3 class="text-terminal-accent font-bold mb-3 flex items-center gap-2">
                    <span>📚</span> 哈佛谈判术评估
                </h3>
                <div class="space-y-3 text-sm">
                    <div class="flex items-start gap-2">
                        <span class="text-blue-400 font-semibold whitespace-nowrap">人问分离：</span>
                        <span class="text-gray-300">${escapeHtml(harvard_analysis.separate_people_from_problem || '未评估')}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <span class="text-blue-400 font-semibold whitespace-nowrap">关注利益：</span>
                        <span class="text-gray-300">${escapeHtml(harvard_analysis.focus_on_interests || '未评估')}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <span class="text-blue-400 font-semibold whitespace-nowrap">创造选项：</span>
                        <span class="text-gray-300">${escapeHtml(harvard_analysis.invent_options || '未评估')}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <span class="text-blue-400 font-semibold whitespace-nowrap">客观标准：</span>
                        <span class="text-gray-300">${escapeHtml(harvard_analysis.use_objective_criteria || '未评估')}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <span class="text-blue-400 font-semibold whitespace-nowrap">BATNA运用：</span>
                        <span class="text-gray-300">${escapeHtml(harvard_analysis.batna_usage || '未评估')}</span>
                    </div>
                </div>
            </div>
        `;
    }

    // 关键时刻分析
    if (key_moments && key_moments.length > 0) {
        mainResultHtml += `
            <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
                <h3 class="text-terminal-accent font-bold mb-3 flex items-center gap-2">
                    <span>⚡</span> 关键时刻分析
                </h3>
                <div class="space-y-2">
                    ${key_moments.map(moment => `
                        <div class="text-sm text-gray-300 flex items-start gap-2">
                            <span class="text-yellow-400">→</span>
                            <span>${escapeHtml(moment)}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    // 关系评估
    if (relationship_assessment) {
        mainResultHtml += `
            <div class="mb-6 bg-slate-900 border border-slate-700 rounded-lg p-4">
                <h3 class="text-terminal-accent font-bold mb-2 flex items-center gap-2">
                    <span>🤝</span> 关系评估
                </h3>
                <p class="text-sm text-gray-300">${escapeHtml(relationship_assessment)}</p>
            </div>
        `;
    }

    Elements.analysisResult.innerHTML = mainResultHtml;

    // 优势
    if (strengths.length > 0) {
        Elements.analysisStrengths.innerHTML = strengths.map(s =>
            `<div class="flex items-start gap-2 text-sm mb-2"><span class="text-green-400 mr-1">✓</span><span class="text-gray-300">${escapeHtml(s)}</span></div>`
        ).join('');
    } else {
        Elements.analysisStrengths.innerHTML = '<div class="text-sm text-terminal-textDim">未检测到明显优势</div>';
    }

    // 弱点
    if (weaknesses.length > 0) {
        Elements.analysisWeaknesses.innerHTML = weaknesses.map(s =>
            `<div class="flex items-start gap-2 text-sm mb-2"><span class="text-red-400 mr-1">!</span><span class="text-gray-300">${escapeHtml(s)}</span></div>`
        ).join('');
    } else {
        Elements.analysisWeaknesses.innerHTML = '<div class="text-sm text-terminal-textDim">未检测到明显问题</div>';
    }

    // 建议
    if (recommendations.length > 0) {
        Elements.analysisRecommendations.innerHTML = recommendations.map(s =>
            `<div class="text-sm text-gray-300 mb-2"><span class="text-terminal-accent mr-1">→</span>${escapeHtml(s)}</div>`
        ).join('');
    } else {
        Elements.analysisRecommendations.innerHTML = '<div class="text-sm text-terminal-textDim">暂无具体建议</div>';
    }

    // 使用的技巧
    if (skills_used.length > 0) {
        Elements.analysisSkillsUsed.innerHTML = skills_used.map(s =>
            `<span class="inline-block bg-slate-800 text-terminal-accent px-2 py-1 rounded text-xs mr-2 mb-1">${escapeHtml(s)}</span>`
        ).join('');
    } else {
        Elements.analysisSkillsUsed.innerHTML = '<span class="text-xs text-terminal-textDim">未检测到使用具体技巧</span>';
    }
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
 * AI 随机生成场景并直接进入谈判
 */
async function generateRandomScenario() {
    // API 由服务器统一管理，无需检查本地 API Key

    showToast('正在生成场景，请稍候...', 'info');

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

        // 调用后端代理 AI 生成完整场景（设置 3 分钟超时）
        const sceneController = new AbortController();
        const sceneTimeoutId = setTimeout(() => sceneController.abort(), 180000);

        const aiResponse = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                messages: [
                    { role: 'system', content: '你是一个谈判场景设计专家。请严格按照要求返回JSON格式。' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.8,
                max_tokens: 32000
            }),
            signal: sceneController.signal
        });
        clearTimeout(sceneTimeoutId);

        if (!aiResponse.ok) throw new Error('AI 生成失败');

        const aiData = await aiResponse.json();
        const content = aiData.choices[0].message.content;
        const cleanedContent = content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```json\n?|\n?```/g, '').trim();
        const scenarioData = JSON.parse(cleanedContent);

        // 直接创建场景并保存到后端
        const createResponse = await fetch('/api/scenarios', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: scenarioData.name || '随机场景',
                description: scenarioData.description || '',
                opponent_name: scenarioData.opponent_name || '对手',
                opponent_role: scenarioData.opponent_role || '',
                context: scenarioData.context || '',
                currency: scenarioData.currency || '¥',
                starting_price: parseInt(scenarioData.starting_price) || 0,
                target_price: parseInt(scenarioData.target_price) || 0,
                batna: parseInt(scenarioData.batna) || 0,
                scenario_type: scenarioData.scenario_type || 'non_value',
                goal_description: scenarioData.goal_description || '',
                success_criteria: scenarioData.success_criteria || '',
                max_rounds: parseInt(scenarioData.max_rounds) || 20
            })
        });

        if (!createResponse.ok) throw new Error('保存场景失败');

        const newScenario = await createResponse.json();

        // 添加到本地状态
        AppState.scenarios[newScenario.id] = newScenario;
        AppState.customScenarios.push(newScenario);

        // 设置场景配置
        ScenarioConfig[newScenario.id] = {
            id: newScenario.id,
            name: newScenario.name,
            description: newScenario.description || '',
            opponentName: newScenario.opponent_name,
            opponent_name: newScenario.opponent_name,
            opponentRole: newScenario.opponent_role,
            opponent_role: newScenario.opponent_role,
            startingPrice: newScenario.starting_price || 0,
            starting_price: newScenario.starting_price || 0,
            targetPrice: newScenario.target_price || 0,
            target_price: newScenario.target_price || 0,
            batna: newScenario.batna || 0,
            context: newScenario.context,
            currency: newScenario.currency || '¥',
            scenario_type: newScenario.scenario_type || 'non_value',
            scenarioType: newScenario.scenario_type || 'non_value',
            goal_description: newScenario.goal_description || '',
            goalDescription: newScenario.goal_description || '',
            success_criteria: newScenario.success_criteria || '',
            successCriteria: newScenario.success_criteria || '',
            max_rounds: newScenario.max_rounds || 20,
            maxRounds: newScenario.max_rounds || 20
        };

        showToast(`场景「${newScenario.name}」已生成，开始谈判！`, 'success');

        // 直接进入谈判 - 先设置状态再渲染
        AppState.scenario = newScenario.id;
        AppState.maxRounds = newScenario.max_rounds || 20;
        AppState.negotiationStatus = 'ongoing';
        AppState.statusReason = '';
        AppState.conversationHistory = [];
        AppState.messages = [];
        AppState.currentPrice = newScenario.starting_price || 0;
        AppState.relationshipScore = 50;
        AppState.turnCount = 0;
        AppState.opponentActiveSkill = null;

        // 渲染视图
        showView('negotiation');
        renderNegotiationView(newScenario.id);

        // 更新侧边栏状态
        updateRelationshipThermometer(50);
        updateTurnCount(0);
        updateOpponentSkill(null);

        // 清除分析日志
        Elements.analysisLog.innerHTML = `
            <div class="text-xs text-terminal-textDim text-center py-4">
                发送消息以获取分析...
            </div>
        `;

        Elements.userInput.disabled = false;
        Elements.userInput.focus();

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

// 将 togglePriceFields 暴露到全局作用域（因为 HTML 中使用了 onchange）
window.togglePriceFields = togglePriceFields;

async function loadCustomScenario(scenarioId) {
    const response = await fetch(`/api/scenario/${scenarioId}`);
    if (response.ok) {
        const scenario = await response.json();

        // 设置为当前场景
        ScenarioConfig[scenarioId] = {
            id: scenarioId,
            name: scenario.name,
            description: scenario.description || '',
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
    // 合并场景，避免重复（使用 id 去重）
    const scenarioMap = new Map();

    // 先添加默认场景
    Object.values(ScenarioConfig).forEach(s => {
        if (s.id) scenarioMap.set(s.id, s);
    });

    // 再添加从 API 加载的场景（可能覆盖默认场景的配置）
    Object.values(AppState.scenarios).forEach(s => {
        if (s.id) scenarioMap.set(s.id, s);
    });

    const allScenarios = Array.from(scenarioMap.values());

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
        const difficulty = s.difficulty || 'normal';

        // 检查是否有历史记录
        const hasHistory = AppState.scenarioStates[s.id] && AppState.scenarioStates[s.id].messages.length > 0;
        const historyState = AppState.scenarioStates[s.id];
        const historyTurnCount = historyState?.turnCount || 0;
        const historyStatus = historyState?.negotiationStatus || 'ongoing';

        // 难度标签
        let difficultyBadge = '';
        if (difficulty === 'hard') {
            difficultyBadge = '<span class="text-xs bg-red-900 text-red-300 px-2 py-0.5 rounded whitespace-nowrap">🔥 困难</span>';
        }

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
            <div class="scenario-card bg-slate-900 border border-slate-700 rounded-lg p-5 hover:border-terminal-accent transition-all flex flex-col h-full ${difficulty === 'hard' ? 'border-red-900/50' : ''}">
                <!-- 头部：标题和标签 -->
                <div class="flex items-start gap-2 mb-2">
                    <div class="text-terminal-accent font-semibold text-lg flex-1 min-w-0 leading-tight">${escapeHtml(s.name)}</div>
                </div>
                <div class="flex flex-wrap gap-1 mb-3">
                    <span class="text-xs ${isValueType ? 'bg-blue-900 text-blue-300' : 'bg-purple-900 text-purple-300'} px-2 py-0.5 rounded whitespace-nowrap">
                        ${isValueType ? '💰 价值型' : '🤝 利益型'}
                    </span>
                    ${difficultyBadge}
                    ${statusBadge}
                </div>

                <!-- 内容区：flex-1 让它占据剩余空间 -->
                <div class="flex-1 flex flex-col">
                    <!-- 描述 - 固定2行高度 -->
                    <div class="text-terminal-textDim text-sm mb-3 line-clamp-2 min-h-[2.5rem]">${escapeHtml(description)}</div>

                    <!-- 谈判目标 -->
                    <div class="text-xs mb-3">
                        <span class="text-terminal-textDim">🎯 目标：</span>
                        <span class="text-gray-300">${escapeHtml(goalDescription || (isValueType ? `达成 ${currency}${targetPrice.toLocaleString()}` : '找到双赢方案'))}</span>
                    </div>

                    <!-- 价格信息（价值型）或成功标准（利益型）- 固定高度区域 -->
                    <div class="bg-slate-800/50 rounded p-2 mb-3 min-h-[4.5rem]">
                        ${isValueType ? `
                            <div class="flex items-center justify-between text-xs mb-1">
                                <span class="text-terminal-textDim">起始价</span>
                                <span class="text-gray-300">${escapeHtml(currency)}${startPrice.toLocaleString()}</span>
                            </div>
                            <div class="flex items-center justify-between text-xs mb-1">
                                <span class="text-terminal-textDim">目标价</span>
                                <span class="text-terminal-accent font-semibold">${escapeHtml(currency)}${targetPrice.toLocaleString()}</span>
                            </div>
                            <div class="flex items-center justify-between text-xs">
                                <span class="text-terminal-textDim">BATNA</span>
                                <span class="text-terminal-warning">${escapeHtml(currency)}${(s.batna || 0).toLocaleString()}</span>
                            </div>
                        ` : `
                            <div class="text-xs text-gray-400 line-clamp-3">
                                <span class="text-terminal-textDim">成功标准：</span>
                                ${escapeHtml(s.success_criteria || s.successCriteria || '达成双方都满意的协议')}
                            </div>
                        `}
                    </div>

                    <!-- 对手和回合信息 -->
                    <div class="flex items-center justify-between text-xs mt-auto">
                        <span class="text-terminal-accent truncate max-w-[60%]">👤 ${escapeHtml(opponentName)}</span>
                        <span class="text-terminal-textDim whitespace-nowrap">⏱ ${maxRounds} 回合</span>
                    </div>
                </div>

                <!-- 底部按钮区：始终在底部，固定高度 -->
                <div class="mt-4 pt-3 border-t border-slate-700">
                    <div class="flex gap-2 h-9">
                        ${hasHistory ? `
                            <button class="flex-1 bg-terminal-accent text-slate-950 px-3 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors"
                                    onclick="continueScenario('${s.id}')">
                                继续谈判
                            </button>
                            <button class="w-9 flex items-center justify-center bg-slate-800 text-terminal-warning border border-slate-600 rounded text-sm hover:bg-slate-700 transition-colors"
                                    onclick="resetAndStartScenario('${s.id}', event)"
                                    title="重置进度">
                                ↺
                            </button>
                        ` : `
                            <button class="flex-1 bg-terminal-accent text-slate-950 px-3 py-2 rounded text-sm font-semibold hover:bg-terminal-accentDim transition-colors"
                                    onclick="startScenario('${s.id}')">
                                开始谈判
                            </button>
                        `}
                        ${!s.is_default ? `
                            <button class="w-9 flex items-center justify-center bg-slate-800 text-terminal-danger border border-slate-600 rounded text-sm hover:bg-slate-700 transition-colors"
                                    onclick="handleDeleteScenario('${s.id}', event)"
                                    title="删除场景">
                                🗑
                            </button>
                        ` : ''}
                    </div>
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
            description: scenario.description || '',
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
    const scenarioName = config.name || '谈判场景';
    const description = config.description || '';
    const opponentName = config.opponentName || config.opponent_name;
    const context = config.context;
    const startingPrice = config.startingPrice || config.starting_price || 0;
    const targetPrice = config.targetPrice || config.target_price || 0;
    const batna = config.batna || 0;
    const currency = config.currency || '¥';
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const successCriteria = config.success_criteria || config.successCriteria || '';
    const maxRounds = config.max_rounds || config.maxRounds || 20;
    const isValueType = scenarioType === 'value';

    Elements.opponentName.textContent = opponentName;
    Elements.scenarioContext.textContent = context;

    AppState.maxRounds = maxRounds;

    // 构建价格信息（仅价值型）
    const priceInfoHtml = isValueType && startingPrice > 0 ? `
        <div class="mt-3 pt-3 border-t border-slate-700 grid grid-cols-3 gap-4 text-center">
            <div>
                <div class="text-xs text-terminal-textDim">起始价格</div>
                <div class="text-sm font-semibold text-gray-300">${escapeHtml(currency)}${startingPrice.toLocaleString()}</div>
            </div>
            <div>
                <div class="text-xs text-terminal-textDim">目标价格</div>
                <div class="text-sm font-semibold text-terminal-accent">${escapeHtml(currency)}${targetPrice.toLocaleString()}</div>
            </div>
            <div>
                <div class="text-xs text-terminal-textDim">BATNA</div>
                <div class="text-sm font-semibold text-terminal-warning">${escapeHtml(currency)}${batna.toLocaleString()}</div>
            </div>
        </div>
    ` : '';

    // 构建聊天记录 HTML - 完整场景信息
    let messagesHtml = `
        <div class="message-enter bg-slate-850 border-l-4 border-terminal-accent p-4 rounded-r">
            <!-- 场景标题 -->
            <div class="flex items-center gap-3 mb-3">
                <h3 class="text-lg font-bold text-terminal-accent">${escapeHtml(scenarioName)}</h3>
                <span class="text-xs ${isValueType ? 'bg-blue-900 text-blue-300' : 'bg-purple-900 text-purple-300'} px-2 py-0.5 rounded">
                    ${isValueType ? '价值型谈判' : '利益型谈判'}
                </span>
                <span class="text-xs bg-yellow-900 text-yellow-300 px-2 py-0.5 rounded">
                    继续中
                </span>
            </div>

            <!-- 场景描述 -->
            ${description ? `<p class="text-sm text-gray-400 mb-3">${escapeHtml(description)}</p>` : ''}

            <!-- 场景背景 -->
            <div class="mb-3">
                <div class="text-xs text-terminal-textDim mb-1">📋 场景背景</div>
                <p class="text-sm text-gray-300">${escapeHtml(context)}</p>
            </div>

            <!-- 谈判目标 -->
            <div class="bg-slate-900 rounded p-3 mb-3">
                <div class="text-xs text-terminal-textDim mb-1">🎯 你的目标</div>
                <p class="text-sm text-gray-200 font-medium">${escapeHtml(goalDescription || (isValueType ? `以${currency}${targetPrice.toLocaleString()}或更优的价格达成交易` : '找到满足双方核心利益的解决方案'))}</p>
                ${successCriteria ? `
                <div class="mt-2 pt-2 border-t border-slate-700">
                    <div class="text-xs text-terminal-textDim mb-1">✅ 成功标准</div>
                    <p class="text-xs text-gray-400">${escapeHtml(successCriteria)}</p>
                </div>
                ` : ''}
            </div>

            <!-- 对手信息 -->
            <div class="flex items-center gap-2 mb-2">
                <div class="w-6 h-6 bg-slate-700 rounded-full flex items-center justify-center">
                    <span class="text-xs text-terminal-text">${opponentName.charAt(0)}</span>
                </div>
                <span class="text-sm text-terminal-accent font-medium">${escapeHtml(opponentName)}</span>
                <span class="text-xs text-terminal-textDim">· 最多 ${maxRounds} 回合</span>
            </div>

            ${priceInfoHtml}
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
    if (isValueType && startingPrice > 0) {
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
    const scenarioName = config.name || '谈判场景';
    const description = config.description || '';
    const opponentName = config.opponentName || config.opponent_name;
    const context = config.context;
    const startingPrice = config.startingPrice || config.starting_price || 0;
    const targetPrice = config.targetPrice || config.target_price || 0;
    const batna = config.batna || 0;
    const currency = config.currency || '¥';
    const scenarioType = config.scenario_type || config.scenarioType || 'value';
    const goalDescription = config.goal_description || config.goalDescription || '';
    const successCriteria = config.success_criteria || config.successCriteria || '';
    const maxRounds = config.max_rounds || config.maxRounds || 20;
    const isValueType = scenarioType === 'value';

    Elements.opponentName.textContent = opponentName;
    Elements.scenarioContext.textContent = context;

    // 重置谈判状态
    AppState.negotiationStatus = 'ongoing';
    AppState.statusReason = '';
    AppState.maxRounds = maxRounds;

    // 构建价格信息（仅价值型）
    const priceInfoHtml = isValueType && startingPrice > 0 ? `
        <div class="mt-3 pt-3 border-t border-slate-700 grid grid-cols-3 gap-4 text-center">
            <div>
                <div class="text-xs text-terminal-textDim">起始价格</div>
                <div class="text-sm font-semibold text-gray-300">${escapeHtml(currency)}${startingPrice.toLocaleString()}</div>
            </div>
            <div>
                <div class="text-xs text-terminal-textDim">目标价格</div>
                <div class="text-sm font-semibold text-terminal-accent">${escapeHtml(currency)}${targetPrice.toLocaleString()}</div>
            </div>
            <div>
                <div class="text-xs text-terminal-textDim">BATNA</div>
                <div class="text-sm font-semibold text-terminal-warning">${escapeHtml(currency)}${batna.toLocaleString()}</div>
            </div>
        </div>
    ` : '';

    // 清除聊天记录，显示完整场景信息
    Elements.chatMessages.innerHTML = `
        <div class="message-enter bg-slate-850 border-l-4 border-terminal-accent p-4 rounded-r">
            <!-- 场景标题 -->
            <div class="flex items-center gap-3 mb-3">
                <h3 class="text-lg font-bold text-terminal-accent">${escapeHtml(scenarioName)}</h3>
                <span class="text-xs ${isValueType ? 'bg-blue-900 text-blue-300' : 'bg-purple-900 text-purple-300'} px-2 py-0.5 rounded">
                    ${isValueType ? '价值型谈判' : '利益型谈判'}
                </span>
            </div>

            <!-- 场景描述 -->
            ${description ? `<p class="text-sm text-gray-400 mb-3">${escapeHtml(description)}</p>` : ''}

            <!-- 场景背景 -->
            <div class="mb-3">
                <div class="text-xs text-terminal-textDim mb-1">📋 场景背景</div>
                <p class="text-sm text-gray-300">${escapeHtml(context)}</p>
            </div>

            <!-- 谈判目标 -->
            <div class="bg-slate-900 rounded p-3 mb-3">
                <div class="text-xs text-terminal-textDim mb-1">🎯 你的目标</div>
                <p class="text-sm text-gray-200 font-medium">${escapeHtml(goalDescription || (isValueType ? `以${currency}${targetPrice.toLocaleString()}或更优的价格达成交易` : '找到满足双方核心利益的解决方案'))}</p>
                ${successCriteria ? `
                <div class="mt-2 pt-2 border-t border-slate-700">
                    <div class="text-xs text-terminal-textDim mb-1">✅ 成功标准</div>
                    <p class="text-xs text-gray-400">${escapeHtml(successCriteria)}</p>
                </div>
                ` : ''}
            </div>

            <!-- 对手信息 -->
            <div class="flex items-center gap-2 mb-2">
                <div class="w-6 h-6 bg-slate-700 rounded-full flex items-center justify-center">
                    <span class="text-xs text-terminal-text">${opponentName.charAt(0)}</span>
                </div>
                <span class="text-sm text-terminal-accent font-medium">${escapeHtml(opponentName)}</span>
                <span class="text-xs text-terminal-textDim">· 最多 ${maxRounds} 回合</span>
            </div>

            ${priceInfoHtml}
        </div>

        <!-- 开始提示 -->
        <div class="text-center py-3">
            <span class="text-xs text-terminal-textDim bg-slate-800 px-3 py-1 rounded-full">
                💬 开始输入你的第一句话来开启谈判
            </span>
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
// 服务器配置（API由服务器统一管理）
// ========================================

/**
 * 从服务器获取 API 配置
 */
async function loadServerConfig() {
    try {
        const response = await fetch('/api/config');
        if (response.ok) {
            const config = await response.json();
            AppState.serverConfig = config;
            console.log('服务器API配置已加载:', config);
            return config;
        }
    } catch (error) {
        console.error('加载服务器配置失败:', error);
    }
    return null;
}

// 以下设置相关函数已弃用，保留空函数避免报错
function updateServerConfigDisplay() {}
function openSettingsModal() {}
function closeSettingsModal() {}
function saveSettings() {}
function testApiConnection() {}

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

    // API 由服务器统一管理，无需检查本地 API Key

    // 添加用户消息
    addMessage(userInput, true);
    Elements.userInput.value = '';
    Elements.userInput.disabled = true;

    // 显示正在输入指示器
    setTyping(true);

    try {
        // sendMessage 内部会通过流式接口创建对手消息气泡并逐字显示
        const response = await sendMessage(userInput);

        // 流式接口已在内部处理 setTyping(false) 和消息气泡创建
        // 这里只需更新 HUD 状态面板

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

// 设置按钮已移除，API由服务器统一管理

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
Elements.scenarioModal.addEventListener('click', (e) => {
    if (e.target === Elements.scenarioModal) {
        closeScenarioModal();
    }
});

// ESC 键关闭模态框
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modals = ['scenarioModal'];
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
    // 加载服务器 API 配置（API由服务器统一管理）
    await loadServerConfig();

    // 加载场景列表
    await loadScenarios();

    // 加载保存的场景状态
    loadSavedScenarioStates();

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

// 将需要在 HTML onclick 中使用的函数暴露到全局作用域
window.startScenario = startScenario;
window.continueScenario = continueScenario;
window.resetAndStartScenario = resetAndStartScenario;
window.handleDeleteScenario = handleDeleteScenario;
window.showAnalysisView = showAnalysisView;
window.generateAnalysisReport = generateAnalysisReport;
window.showSkillDetail = showSkillDetail;
window.closeSkillModal = closeSkillModal;
