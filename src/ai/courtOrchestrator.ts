import { OFFICE_LABELS } from '../engine/dateUtils'
import type {
  ActionTier,
  ActiveAudience,
  AIConfig,
  ArmyId,
  AudienceMessage,
  FactionId,
  GameState,
  MemoryRecord,
  Minister,
  ReformId,
  ReformState,
  RegionId,
  WhitelistedAction,
} from '../engine/types'
import { callChatCompletion, extractJsonObject, isAIConfigured } from './client'
import {
  analyzeParticipantRelationships,
  formatMemoriesForPrompt,
  formatRelationshipsForPrompt,
  MEMORY_KIND_LABELS,
  selectRelevantMemories,
} from './memory'
import {
  ACTION_CATALOG_PROMPT,
  ARMY_LABELS,
  AudienceDecreeSchema,
  AudienceRoundSchema,
  REFORM_LABELS,
  REGION_LABELS,
  summarizeStateForPrompt,
} from './schemas'

const FACTION_LABELS: Record<FactionId, string> = {
  donglin: '东林清流',
  eunuch: '司礼厂卫',
  nobles: '勋贵宗室',
  pragmatists: '实干边军',
}

const AUDIENCE_MAGIC_CHEAT_PATTERN =
  /(一亿|十亿|千万两|无限银|无限钱|凭空变|核弹|原子弹|机关枪|加特林|坦克|飞机|导弹|航母|火箭炮|手枪|步枪|ak47|天雷劈死|原地暴毙|皇太极死|李自成死|作弊|开挂|外挂|修改器)/i

function collectAudienceFocusIds(state: GameState, audience: ActiveAudience): string[] {
  const focus = new Set<string>(audience.participantIds)
  for (const id of audience.participantIds) {
    const m = state.ministers[id]
    if (m) focus.add(m.faction)
  }
  if (audience.sourceMemorialId) {
    const src = state.memorials.find((m) => m.id === audience.sourceMemorialId)
    if (src) {
      focus.add(src.senderId)
      focus.add(src.senderFaction)
      if (src.groundTruth.involvedMinisterId) {
        focus.add(src.groundTruth.involvedMinisterId)
      }
    }
  }
  return Array.from(focus)
}

function getActiveTroubledReforms(state: GameState): ReformState[] {
  if (!state.reforms) return []
  return (Object.values(state.reforms) as ReformState[])
    .filter((r) => r.status === 'pushing' || r.status === 'stalled')
    .sort((a, b) => b.resistance - a.resistance)
}

function formatParticipants(state: GameState, participantIds: string[]): string {
  const presentSet = new Set(participantIds)
  return participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))
    .map((m) => {
      const title = m.office ? OFFICE_LABELS[m.office] : '入值重臣'
      const fearLevel = Math.round(
        state.emperor.suspicion * 0.5 + state.chillingEffect * 0.5 - m.loyalty * 0.3,
      )
      const fearDesc =
        fearLevel > 40
          ? '极高（战战兢兢，惯于明哲保身/甩锅，唯刚烈者仍敢死谏）'
          : fearLevel > 24
            ? '偏高（谨言慎行，暗自试探圣意）'
            : '尚稳'

      const presentRivals = (m.rivals ?? [])
        .filter((rid) => presentSet.has(rid))
        .map((rid) => state.ministers[rid]?.name)
        .filter(Boolean)
      const presentAllies = (m.allies ?? [])
        .filter((aid) => presentSet.has(aid))
        .map((aid) => state.ministers[aid]?.name)
        .filter(Boolean)
      const fallenAllies = (m.allies ?? [])
        .map((aid) => state.ministers[aid])
        .filter((am): am is Minister => Boolean(am && (am.status === 'executed' || am.status === 'imprisoned')))
        .map((am) => `${am.name}(${am.status === 'executed' ? '已斩' : '下狱'})`)

      const relParts: string[] = []
      if (presentRivals.length > 0) relParts.push(`在场政敌：${presentRivals.join('、')}`)
      if (presentAllies.length > 0) relParts.push(`在场同党：${presentAllies.join('、')}`)
      if (fallenAllies.length > 0) relParts.push(`蒙难故友：${fallenAllies.join('、')}`)
      if ((m.sabotageCount ?? 0) > 0) relParts.push(`曾暗中掣肘/阳奉阴违 ${m.sabotageCount} 次`)

      const lines = [
        `- ${m.name}（id:${m.id}，${title}，派系:${FACTION_LABELS[m.faction]}/${m.faction}，能力:${m.ability}，廉洁:${m.integrity}，忠诚:${m.loyalty}，畏罪戒心:${fearDesc}）`,
        `  性格：${m.personality}`,
        `  隐藏私心/议程：${m.agenda}`,
      ]
      if (m.historicalQuote) {
        lines.push(`  惯用口吻参考：「${m.historicalQuote}」`)
      }
      if (relParts.length > 0) {
        lines.push(`  殿上人脉与心结：${relParts.join('；')}`)
      }
      return lines.join('\n')
    })
    .join('\n')
}

function clipText(text: string, maxLen: number): string {
  const clean = text.trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen).replace(/[，。、；：！？]+$/, '')}…`
}

function buildGrudgeHook(
  minister: Minister,
  state: GameState,
  topGrudge: MemoryRecord | undefined,
  fallenAlly: Minister | undefined,
  scared: boolean,
): string | null {
  const bold = minister.integrity >= 78 || minister.loyalty >= 82

  if (fallenAlly) {
    const fate = fallenAlly.status === 'executed' ? '喋血菜市口' : '身陷诏狱'
    if (bold) {
      return `陛下既问至此，臣斗胆翻一句旧账：昔日${fallenAlly.name}何等忠勤，尚且落得${fate}！如今朝堂之上，谁还敢贸然替社稷担责？`
    }
    return `（眼角微抽，压低声音）臣不敢妄议……只是想起昔年${fallenAlly.name}${fate}之惨状，臣等至今心有余悸，凡事总得多留几分余地。`
  }

  if (topGrudge) {
    const snippet = clipText(topGrudge.summary, 28)
    const kindLabel = MEMORY_KIND_LABELS[topGrudge.kind]
    if (topGrudge.kind === 'execution' || topGrudge.kind === 'scapegoat') {
      if (bold) {
        return `陛下莫怪诸臣吞吞吐吐！${topGrudge.dateLabel}「${snippet}」一案墨迹未干，满朝文武皆有兔死狐悲之寒，若不先安臣心，政令安能畅行？`
      }
      return `（额头渗汗，话中有话）${topGrudge.dateLabel}那桩${kindLabel}旧事（「${snippet}」），百官谁人不知、谁人不惧？臣微末之躯，万死不敢擅专！`
    }
    if (topGrudge.kind === 'reform_clash') {
      return bold
        ? `自${topGrudge.dateLabel}「${snippet}」以来，朝野怨气早积，陛下若不权衡缓急，恐激出更大变故！`
        : `（借题叹息）前番${topGrudge.dateLabel}「${snippet}」已令四方震动，如今岂可再添新怨？`
    }
    if (topGrudge.kind === 'broken_promise' || topGrudge.kind === 'secret_peace') {
      return bold
        ? `臣直言犯颜：${topGrudge.dateLabel}「${snippet}」犹在人耳，君无戏言，今若再出尔反尔，天下士心散矣！`
        : `（偷瞥龙颜，欲言又止）${topGrudge.dateLabel}「${snippet}」之后，外廷议论纷纷，臣实在不知圣意究竟何向。`
    }
    if (scared) {
      return `（伏地连叩）臣犹记${topGrudge.dateLabel}「${snippet}」之旧事，今日唯听圣裁，绝不敢多生枝节！`
    }
  }

  if (state.executedMinisterNames.length > 0 && (scared || bold)) {
    const victim = state.executedMinisterNames[state.executedMinisterNames.length - 1]
    return bold
      ? `自${victim}伏法以来，九卿皆以明哲保身为能事！陛下今日纵然急切，试问满殿还有几人敢替陛下啃这硬骨头？`
      : `（偷瞄殿外锦衣卫，喉结滚动）前车之鉴不远，${victim}的下场历历在目……此事还是请阁部公议，臣万不敢独断！`
  }

  return null
}

function buildOfflineAudienceRound(
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
): AudienceMessage[] {
  const focusIds = collectAudienceFocusIds(state, audience)
  const relationships = analyzeParticipantRelationships(state, audience.participantIds)
  const { participants, rivalPairs, allyPairs, fallenAllyBonds } = relationships

  if (participants.length === 0) {
    return [
      {
        id: `fb_aud_${Date.now()}_0`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: '乾清宫内一时鸦雀无声，值班内侍低头屏息，静候陛下圣裁。',
      },
    ]
  }

  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const grudgeMemories = relevantMemories.filter(
    (m) =>
      m.kind === 'execution' ||
      m.kind === 'scapegoat' ||
      m.kind === 'broken_promise' ||
      m.kind === 'reform_clash' ||
      m.kind === 'secret_peace' ||
      m.kind === 'factional_purge',
  )
  const topGrudge = grudgeMemories[audience.round % Math.max(1, grudgeMemories.length)] ?? relevantMemories[0]
  const troubledReforms = getActiveTroubledReforms(state)
  const topReform = troubledReforms[0]
  const scared = state.chillingEffect >= 55 || state.emperor.suspicion >= 65
  const lowEfficiency = (state.executionEfficiency ?? 1) < 0.72
  const speechTag = emperorSpeech.slice(0, 14)

  const fallenByMinisterId = new Map<string, Minister>()
  for (const bond of fallenAllyBonds) {
    if (!fallenByMinisterId.has(bond.minister.id)) {
      fallenByMinisterId.set(bond.minister.id, bond.fallen)
    }
  }

  const messages: AudienceMessage[] = []
  const usedIds = new Set<string>()
  const baseTs = Date.now()
  let grudgeUsed = false

  const makeMinisterMsg = (m: Minister, idx: number, mood: string, content: string): AudienceMessage => ({
    id: `fb_aud_${baseTs}_${idx}`,
    role: 'minister',
    speakerId: m.id,
    speakerName: m.name,
    speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
    faction: m.faction,
    mood,
    content,
  })

  if (rivalPairs.length > 0) {
    const pair = rivalPairs[audience.round % rivalPairs.length]
    const first = audience.round % 2 === 0 ? pair.a : pair.b
    const second = audience.round % 2 === 0 ? pair.b : pair.a
    usedIds.add(first.id)
    usedIds.add(second.id)

    // Speaker 1: pushes agenda / brings up grudge + stabs rival
    const firstGrudge = buildGrudgeHook(
      first,
      state,
      topGrudge,
      fallenByMinisterId.get(first.id),
      scared,
    )
    const firstReformNote =
      topReform && topReform.opposingFaction === first.faction
        ? `眼下强推「${topReform.shortName}」（阻力已达${topReform.resistance}），四方骚动，正是${second.name}辈操切误国！`
        : ''
    let firstContent: string
    if (firstGrudge && audience.round % 2 === 0) {
      grudgeUsed = true
      firstContent = `${firstGrudge} 偏生${second.name}还在陛下面前粉饰巧言，臣请陛下先问清他这笔糊涂账！`
    } else if (firstReformNote) {
      firstContent = `回禀陛下，就「${speechTag}」一节，${firstReformNote} 臣以为当务之急乃${first.agenda.slice(0, 24)}，切莫被${second.name}蒙蔽圣听！`
    } else {
      firstContent = `回禀陛下，陛下问及「${speechTag}」，臣不敢隐瞒：当务之急实乃${first.agenda.slice(0, 26)}！至于${second.name}一味推诿空谈，误了国事却想让别人背锅，臣实不服！`
    }
    messages.push(
      makeMinisterMsg(
        first,
        0,
        scared ? '眼角紧绷，借势甩锅政敌' : '抱笏出班，直刺政敌要害',
        firstContent,
      ),
    )

    // Speaker 2: rival bites back sharply, bringing up grudge or exposing hypocrisy
    const secondGrudge = !grudgeUsed
      ? buildGrudgeHook(second, state, topGrudge, fallenByMinisterId.get(second.id), scared)
      : null
    let secondContent: string
    if (secondGrudge) {
      grudgeUsed = true
      secondContent = `（冷笑一声，斜睨${first.name}）${first.name}好一张利口，倒会往同僚身上泼脏水！${secondGrudge}`
    } else if (lowEfficiency) {
      secondContent = `（面色铁青，截口抢白）${first.name}张口闭口指责他人，却不看看如今太仓仅余 ${Math.round(state.fiscal.taicang)} 万两、政令出宫便打折扣！依臣所见，此事还是由${first.name}自家立下军令状去办，免得事败又往臣头上推！`
    } else {
      secondContent = `（拂袖出列，字字藏针）陛下切莫偏听${first.name}一面之词！他口称公心，实则不过为${FACTION_LABELS[first.faction]}谋私罢了！眼下太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，臣以为须行${second.agenda.slice(0, 24)}，方不致步步踏空！`
    }
    messages.push(
      makeMinisterMsg(
        second,
        1,
        '冷笑反唇，与政敌当庭互咬',
        secondContent,
      ),
    )

    // Optional Speaker 3: ally chimes in to back one of them, OR a blunt third minister drops a grudge bomb
    const remaining = participants.filter((p) => !usedIds.has(p.id))
    const allyHelper = remaining.find(
      (p) =>
        p.allies?.includes(first.id) ||
        p.allies?.includes(second.id) ||
        first.allies?.includes(p.id) ||
        second.allies?.includes(p.id),
    )
    const third = allyHelper ?? remaining[0]
    if (third) {
      usedIds.add(third.id)
      const backed =
        third.allies?.includes(first.id) || first.allies?.includes(third.id)
          ? first
          : third.allies?.includes(second.id) || second.allies?.includes(third.id)
            ? second
            : null
      if (backed) {
        messages.push(
          makeMinisterMsg(
            third,
            2,
            '轻咳出班，暗中替同党递台阶',
            `（缓步趋前替${backed.name}圆场）陛下息怒！${backed.name}虽言辞急切，实乃一片苦心，所陈亦非无据。眼下国步维艰，若再内耗互攻，只怕正中关外与流寇下怀，伏乞陛下折中裁夺！`,
          ),
        )
      } else {
        const thirdFallen = fallenByMinisterId.get(third.id)
        const thirdGrudge =
          !grudgeUsed || Boolean(thirdFallen)
            ? buildGrudgeHook(third, state, topGrudge, thirdFallen, scared)
            : null
        messages.push(
          makeMinisterMsg(
            third,
            2,
            thirdGrudge ? '长叹叩首，借旧账警醒圣心' : '冷眼旁观，各打五十大板',
            thirdGrudge ??
              `（沉声奏道）二位大人在御前相争，于国何益？如今政令通达仅 ${Math.round((state.executionEfficiency ?? 1) * 100)}%，臣唯求陛下明断方略，勿令空议误了战机！`,
          ),
        )
      }
    }

    const hintParts: string[] = [`${first.name}与${second.name}素为政敌，当庭互相拆台甩锅`]
    if (topGrudge) {
      hintParts.push(`「${clipText(topGrudge.summary, 20)}」之旧账余波犹在，殿中暗流汹涌`)
    } else if (lowEfficiency) {
      hintParts.push('朝堂阳奉阴违成风，诸臣皆存推责之心')
    }
    messages.push({
      id: `fb_hint_${baseTs}`,
      role: 'narrator',
      speakerName: '殿前见闻',
      content: `${hintParts.join('；')}。`,
    })
  } else if (allyPairs.length > 0) {
    const pair = allyPairs[audience.round % allyPairs.length]
    const first = pair.a
    const second = pair.b
    usedIds.add(first.id)
    usedIds.add(second.id)

    const firstGrudge = buildGrudgeHook(
      first,
      state,
      topGrudge,
      fallenByMinisterId.get(first.id),
      scared,
    )
    if (firstGrudge) grudgeUsed = true
    messages.push(
      makeMinisterMsg(
        first,
        0,
        firstGrudge ? '神色凝重，借旧事隐晦进言' : '从容陈词，试探圣意',
        firstGrudge ??
          `回禀陛下，就「${speechTag}」一事，臣以为当以${first.agenda.slice(0, 26)}为要。太仓仅余 ${Math.round(state.fiscal.taicang)} 万两，不可轻举妄动。`,
      ),
    )

    messages.push(
      makeMinisterMsg(
        second,
        1,
        '连忙出班附议，与同党一唱一和',
        `（趋前拱手，顺势帮腔）臣附议${first.name}之言！${first.name}老成谋国，所忧正是臣等肺腑之虑。${
          topReform
            ? `况且「${topReform.shortName}」新政阻力高达 ${topReform.resistance}，正宜审慎权衡，免寒天下士心！`
            : `伏乞陛下采纳良言，体恤臣下办差之难！`
        }`,
      ),
    )

    const outsider = participants.find((p) => !usedIds.has(p.id))
    if (outsider) {
      const outsiderFallen = fallenByMinisterId.get(outsider.id)
      const outGrudge =
        !grudgeUsed || Boolean(outsiderFallen)
          ? buildGrudgeHook(outsider, state, topGrudge, outsiderFallen, scared)
          : null
      messages.push(
        makeMinisterMsg(
          outsider,
          2,
          outGrudge ? '长叹出班，暗翻昔年旧账' : '微微皱眉，暗防二臣抱团',
          outGrudge ??
            `（冷眼瞥向二人）二位同声相和倒是齐心，只是事急从权，若一味因循拖延，谁来替陛下收拾残局？`,
        ),
      )
    }

    messages.push({
      id: `fb_hint_${baseTs}`,
      role: 'narrator',
      speakerName: '殿前见闻',
      content: `${first.name}与${second.name}同气连枝，殿上一唱一和互相递台阶${
        topGrudge ? `，言辞间亦暗藏对往年旧案的忌惮` : ''
      }。`,
    })
  } else {
    // No explicit rival/ally pair: still surface grudges, reform friction, efficiency & faction tension
    const speakers = participants.slice(0, 2)
    speakers.forEach((m, idx) => {
      const fallen = fallenByMinisterId.get(m.id)
      const grudge =
        (!grudgeUsed && (idx === 0 || scared)) || Boolean(fallen)
          ? buildGrudgeHook(m, state, topGrudge, fallen, scared)
          : null
      if (grudge) grudgeUsed = true

      let content: string
      if (grudge) {
        content = grudge
      } else if (topReform && topReform.opposingFaction === m.faction) {
        content = `（蹙眉伏奏）陛下问及「${speechTag}」，臣不敢欺君：今朝强推「${topReform.shortName}」阻力已至 ${topReform.resistance}，${FACTION_LABELS[m.faction]}怨声载道，若不稍作安抚，恐百事掣肘！`
      } else if (scared || lowEfficiency) {
        content = `（冷汗直流，连忙伏地）陛下圣明！臣万死不敢妄议，此事干系重大，还请发交内阁六部会同核议，只是${m.agenda.slice(0, 22)}，望陛下体恤下情！`
      } else if (idx === 0) {
        content = `回禀陛下，就「${speechTag}」一节，臣以为当务之急乃${m.agenda.slice(0, 26)}，不可听信他派浮言！`
      } else {
        content = `（斜睨同僚一眼，出班奏道）陛下切莫偏听偏信！眼下太仓仅余 ${Math.round(state.fiscal.taicang)} 万两、漕运命脉 ${Math.round(state.grainCanalHealth ?? 70)}/100，若只顾空谈，恐误国事！臣愿再听圣谕。`
      }

      messages.push(
        makeMinisterMsg(
          m,
          idx,
          grudge
            ? '神色凛然，言辞暗翻旧账'
            : scared
              ? '噤若寒蝉，频频叩首'
              : idx === 0
                ? '慨然陈词，暗藏机锋'
                : '皱眉反驳，互推干系',
          content,
        ),
      )
    })

    if (topGrudge || lowEfficiency) {
      messages.push({
        id: `fb_hint_${baseTs}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: topGrudge
          ? `殿中虽未明言，然「${clipText(topGrudge.summary, 20)}」之旧账如芒在背，诸臣各有保留。`
          : `如今政令通达率仅 ${Math.round((state.executionEfficiency ?? 1) * 100)}%，殿中多有观望敷衍之意。`,
      })
    }
  }

  return messages
}

function buildOfflineAudienceDecree(
  state: GameState,
  audience: ActiveAudience,
  finalDecreeText: string,
): {
  outcomeSummary: string
  actions: WhitelistedAction[]
  chronicleNote: string
  usedAI: boolean
} {
  const txt = finalDecreeText.trim()

  if (AUDIENCE_MAGIC_CHEAT_PATTERN.test(txt)) {
    return {
      outcomeSummary:
        '乾清宫一时死寂，诸臣面面相觑，半晌方战战兢兢齐声叩首：“陛下此谕惊世骇俗，非臣等凡胎所能奉行！太仓如洗，神兵天银无处可寻，伏乞陛下保重龙体、另颁可行方略！”',
      actions: [
        { type: 'EMPEROR_TRAIT', trait: 'prestige', delta: -4 },
        { type: 'EMPEROR_TRAIT', trait: 'stubbornness', delta: 3 },
      ],
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝出奇诡之谕，群臣惊愕莫能行。`,
      usedAI: false,
    }
  }

  const relationships = analyzeParticipantRelationships(state, audience.participantIds)
  const { participants, rivalPairs, allyPairs } = relationships
  const focusIds = collectAudienceFocusIds(state, audience)
  const topMemory = selectRelevantMemories(state, focusIds, 1)[0]

  const parsedActions: WhitelistedAction[] = []
  const reactionNotes: string[] = []

  // Detect named attending minister discipline
  const namedMinister = participants.find((m) => txt.includes(m.name))
  if (namedMinister) {
    if (/(斩|杀|凌迟|处死|正法)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'execute',
      })
      const rival = rivalPairs.find((p) => p.a.id === namedMinister.id || p.b.id === namedMinister.id)
      const rivalName = rival ? (rival.a.id === namedMinister.id ? rival.b.name : rival.a.name) : null
      reactionNotes.push(
        `锦衣卫当殿摘去${namedMinister.name}乌纱拖出午门！${
          rivalName ? `${rivalName}垂眸掩住嘴角一丝冷笑，` : ''
        }其余诸臣无不股栗变色。`,
      )
    } else if (/(下狱|拿问|锦衣卫|诏狱)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'imprison',
      })
      reactionNotes.push(`圣旨一下，${namedMinister.name}脸色惨白被押赴诏狱，同党皆不敢仰视。`)
    } else if (/(罢官|革职|免职|滚回家)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'dismiss',
      })
      reactionNotes.push(`${namedMinister.name}叩首谢恩摘帽退班，殿中政敌暗松一口气。`)
    } else if (/(抄家|籍没)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'confiscate',
      })
      reactionNotes.push(`厂卫火速奉旨查封${namedMinister.name}府邸，满朝勋贵文官人人自危。`)
    } else if (/(嘉奖|重用|升赏|慰勉|倚重)/.test(txt)) {
      parsedActions.push({
        type: 'DISCIPLINE_MINISTER',
        ministerId: namedMinister.id,
        measure: 'praise',
      })
      reactionNotes.push(`${namedMinister.name}受宠若惊，叩首泣谢圣恩；其政敌则在班列中暗自咬牙。`)
    }
  }

  // Detect scapegoat / grudge intent
  if (/(顶缸|背锅|替罪|推罪)/.test(txt)) {
    const victim = namedMinister ?? participants[0]
    parsedActions.push({
      type: 'RECORD_GRUDGE',
      kind: 'scapegoat',
      involvedIds: victim ? [victim.id, victim.faction] : focusIds.slice(0, 2),
      summary: `乾清宫廷议「${audience.topic.slice(0, 14)}」中，陛下决意令臣下顶缸背锅，朝野寒心。`,
      weight: 8,
    })
    parsedActions.push({ type: 'ADJUST_GLOBAL', stat: 'chillingEffect', sign: 1, tier: 'small' })
    reactionNotes.push('此谕一出，殿下诸臣眼神骤冷，各自暗记这笔君臣旧账。')
  }

  // Detect cross-region redeployment
  if (/(调|回援|驰援|移防|南下|北上|入卫|勤王)/.test(txt)) {
    let dest: RegionId | null = null
    if (/(辽东|山海关|宁远|关外)/.test(txt)) dest = 'liaodong'
    else if (/(京畿|京师|北京|勤王|入卫)/.test(txt)) dest = 'jingji'
    else if (/(中原|河南|陕西|洛阳|西安|剿贼|剿寇)/.test(txt)) dest = 'central'
    else if (/(南京|金陵|留都)/.test(txt)) dest = 'nanjing'
    else if (/(江南|苏杭|东南)/.test(txt)) dest = 'jiangnan'

    let army: ArmyId | null = null
    if (/(关宁|辽东军|吴三桂)/.test(txt)) army = 'guanning'
    else if (/(秦军|陕军|孙传庭)/.test(txt)) army = 'qinjun'
    else if (/(京营|三大营)/.test(txt)) army = 'jingying'
    else if (/(乡勇|团练)/.test(txt)) army = 'militia'

    if (dest && army) {
      parsedActions.push({ type: 'REDEPLOY_ARMY', army, destination: dest })
      reactionNotes.push(
        `兵部领金牌火速发令，着${ARMY_LABELS[army]}拔营移师${REGION_LABELS[dest]}（行军需时一季），阁臣私语原驻地防务恐现空虚。`,
      )
    }
  }

  // Detect reform stance
  const reformMatch: Array<[RegExp, ReformId]> = [
    [/(开海|海禁|海贸|番银)/, 'maritime_trade'],
    [/(商税|清丈|江南税)/, 'commercial_tax'],
    [/(火器|西学|红夷|大炮|农政)/, 'western_firearms'],
    [/(宗禄|宗室|亲王禄|裁禄)/, 'clan_stipend_cut'],
    [/(京营|三大营|空饷)/, 'jingying_overhaul'],
  ]
  for (const [re, reformId] of reformMatch) {
    if (!re.test(txt)) continue
    const stance: 'push' | 'compromise' | 'suspend' = /(停办|暂缓|作罢|停止|撤回)/.test(txt)
      ? 'suspend'
      : /(妥协|安抚|缓推|折中)/.test(txt)
        ? 'compromise'
        : 'push'
    const tier: ActionTier = /(强推|严办|铁腕|彻底)/.test(txt) ? 'large' : 'medium'
    parsedActions.push({ type: 'ADVANCE_REFORM', reform: reformId, stance, tier })
    reactionNotes.push(
      stance === 'suspend'
        ? `「${REFORM_LABELS[reformId]}」敕令暂缓，反对派暗中吁出一口长气。`
        : stance === 'compromise'
          ? `「${REFORM_LABELS[reformId]}」改以折中安抚缓推，殿中剑拔弩张之势略缓。`
          : `陛下当庭拍板力推「${REFORM_LABELS[reformId]}」，既得利益诸臣脸色齐变！`,
    )
    break
  }

  // Detect neitang / grain canal
  if (/(内帑|私银|私房)/.test(txt)) {
    parsedActions.push({ type: 'TRANSFER_NEITANG_TO_TAICANG', tier: 'medium' })
    reactionNotes.push('陛下亲发内帑救急，户部与实干诸臣无不叩首感泣。')
  }
  if (/(漕运|运河|疏浚|护漕|粮船)/.test(txt)) {
    parsedActions.push({ type: 'ADJUST_GLOBAL', stat: 'grainCanalHealth', sign: 1, tier: 'medium' })
    reactionNotes.push('漕运总督火速领旨疏浚运道、增兵护卫粮船。')
  }

  if (parsedActions.length > 0) {
    const courtTail =
      allyPairs.length > 0
        ? `退班之际，${allyPairs[0].a.name}与${allyPairs[0].b.name}交换了一个讳莫如深的眼神。`
        : topMemory
          ? `满殿重臣犹记${topMemory.dateLabel}旧事，领旨退班时步履格外沉重。`
          : '诸臣齐声山呼领旨，各自怀着心事退出乾清宫。'
    return {
      outcomeSummary: `${reactionNotes.join(' ')} ${courtTail}`,
      actions: parsedActions.slice(0, 6),
      chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝亲断「${txt.slice(0, 22)}」。`,
      usedAI: false,
    }
  }

  // Fallback to best-matching preset decree with relationship/memory flavor
  const matchedPreset =
    audience.fallbackDecrees.find((d) => {
      const keywords = d.label.slice(0, 8)
      return txt.includes(keywords.slice(0, 2)) || txt.includes(keywords.slice(2, 4))
    }) ?? audience.fallbackDecrees[0]

  const baseOutcome =
    matchedPreset?.outcomeText ??
    `众臣听罢陛下「${txt.slice(0, 24)}」之圣裁，齐声山呼领旨退班。`
  const memoryPostscript =
    rivalPairs.length > 0
      ? `（出殿后，${rivalPairs[0].a.name}与${rivalPairs[0].b.name}各自冷哼一声，拂袖分道而去。）`
      : topMemory && state.chillingEffect >= 50
        ? `（诸臣犹记${topMemory.dateLabel}「${clipText(topMemory.summary, 20)}」之旧账，退班之时无不神色凝重。）`
        : ''

  return {
    outcomeSummary: `${baseOutcome}${memoryPostscript}`,
    actions: matchedPreset?.actions ?? [{ type: 'EMPEROR_TRAIT', trait: 'prestige', delta: 3 }],
    chronicleNote: `乾清宫廷议「${audience.topic.slice(0, 14)}」，帝亲断施行。`,
    usedAI: false,
  }
}

export async function runAudienceRound(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  emperorSpeech: string,
): Promise<{
  newMessages: AudienceMessage[]
  usedAI: boolean
  errorNote?: string
}> {
  const participants = audience.participantIds
    .map((id) => state.ministers[id])
    .filter((m): m is Minister => Boolean(m))

  if (!isAIConfigured(config) || !config.layers.audience) {
    return {
      newMessages: buildOfflineAudienceRound(state, audience, emperorSpeech),
      usedAI: false,
    }
  }

  const focusIds = collectAudienceFocusIds(state, audience)
  const relevantMemories = selectRelevantMemories(state, focusIds, 6)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const relationshipsSection = formatRelationshipsForPrompt(state, audience.participantIds)

  const transcript = audience.messages
    .slice(-10)
    .map((m) => `${m.speakerName}${m.mood ? `（${m.mood}）` : ''}：${m.content}`)
    .join('\n')

  const systemPrompt = `你是《崇祯模拟器》的【乾清宫御前廷议多角色导演】。
你要同时精准扮演在场的 2–4 位明末历史重臣，在陛下（玩家）质询后，安排 2–3 位大臣轮番出班发言、暗中交锋、互相甩锅、暗中帮腔或犯颜直谏。

【扮演与戏剧冲突铁律】：
1. 文风：半文言白话，有明末朝堂窒息感与刀光剑影，但不拗口；可适度穿插官场冷幽默（例如东林爱惜羽毛绝不背黑锅、勋贵哭穷、奸滑首辅打太极）。
2. **必须翻旧账（长期记忆联动）**：仔细阅读【君臣旧账与朝野长期记忆】及【故友蒙难心结】。若陛下往年曾诛杀良将重臣（如袁崇焕、陈新甲等）、令大臣替罪顶缸、食言毁约、强推高阻力变法惹怒在场派系，或当前朝野寒心值偏高，在场大臣**必须隐晦或尖锐地翻旧账**！圆滑怯懦者借“前车之鉴”“臣不敢忘昔年旧案”阴阳敲打、借故推责；刚直忠烈者（如刘宗周、卢象升、孙传庭、倪元璐等）或故友蒙难者要直指君心、质问前事！
3. **政敌必须互相拆台甩锅**：仔细阅读【在场重臣政敌与同党关系网】。凡互为政敌宿怨（rivals）者同列殿前，**必须互相拆台、冷嘲热讽、借题发挥、互相甩锅**，绝不让对方在御前轻易揽功或脱身。
4. **同党必须暗中帮腔**：凡互为同党渊源（allies）者，一方遭陛下逼问或被政敌攻讦时，另一方须**适时圆场、暗中帮腔、递台阶或合力游说**。
5. **政令通达与性格还原**：每位大臣严格忠实于自己的性格、派系、廉洁度、隐藏私心与惯用口吻。若皇帝猜忌值或寒心值高、或政令通达率低于 72%，怯懦/贪腐大臣会疯狂磕头打太极、阳奉阴违、报喜不报忧；唯极忠廉者才敢顶撞说实话。
6. 严禁替皇帝说话，也不要直接念出系统数值标签；speakerId 必须严格选自当前在场重臣的 id 列表。

输出单个 JSON 对象：
{
  "speeches": [
    {
      "speakerId": "在场某位大臣的id",
      "mood": "4-14字神态动作描写，如：额头渗汗，偷瞥首辅",
      "content": "35-150字极具个性的半文言白话朝堂发言"
    }
  ],
  "narratorHint": "可选：一句话点破殿中政敌暗流、同党默契或旧账余波"
}`

  const userPrompt = `【廷议议题】：${audience.topic}
【背景】：${audience.context}
【当前大明朝局】：
${summarizeStateForPrompt(state)}

${memoriesSection}

${relationshipsSection}

【在场重臣档案】：
${formatParticipants(state, audience.participantIds)}

【此前殿中对话】：
${transcript || '（廷议甫开，群臣静候圣问）'}

【陛下刚刚开口发问/斥责】：
「${emperorSpeech}」

请导演本轮 2–3 位重臣的精彩交锋（切记落实翻旧账、政敌互怼与同党帮腔），严格输出 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.82, maxTokens: 1100 },
    )
    const parsed = AudienceRoundSchema.parse(extractJsonObject(raw))
    const newMessages: AudienceMessage[] = parsed.speeches
      .map((sp, i): AudienceMessage | null => {
        const m =
          state.ministers[sp.speakerId] ??
          (participants.length > 0 ? participants[i % participants.length] : undefined)
        if (!m) return null
        return {
          id: `ai_aud_${Date.now()}_${i}`,
          role: 'minister',
          speakerId: m.id,
          speakerName: m.name,
          speakerTitle: m.office ? OFFICE_LABELS[m.office] : '殿前重臣',
          faction: m.faction,
          mood: sp.mood,
          content: sp.content,
        }
      })
      .filter((msg): msg is AudienceMessage => Boolean(msg))
    if (parsed.narratorHint) {
      newMessages.push({
        id: `ai_hint_${Date.now()}`,
        role: 'narrator',
        speakerName: '殿前见闻',
        content: parsed.narratorHint,
      })
    }
    return { newMessages, usedAI: true }
  } catch (err) {
    return {
      newMessages: buildOfflineAudienceRound(state, audience, emperorSpeech),
      usedAI: false,
      errorNote: err instanceof Error ? err.message : 'AI 廷议调用失败，已切换本地对话',
    }
  }
}

export async function concludeAudienceByDecree(
  config: AIConfig,
  state: GameState,
  audience: ActiveAudience,
  finalDecreeText: string,
): Promise<{
  outcomeSummary: string
  actions: WhitelistedAction[]
  chronicleNote: string
  usedAI: boolean
}> {
  if (!isAIConfigured(config) || !config.layers.audience) {
    return buildOfflineAudienceDecree(state, audience, finalDecreeText)
  }

  const focusIds = collectAudienceFocusIds(state, audience)
  const relevantMemories = selectRelevantMemories(state, focusIds, 5)
  const memoriesSection = formatMemoriesForPrompt(relevantMemories)
  const relationshipsSection = formatRelationshipsForPrompt(state, audience.participantIds)

  const transcript = audience.messages
    .map((m) => `${m.speakerName}：${m.content}`)
    .join('\n')

  const systemPrompt = `你是《崇祯模拟器》的【御前廷议裁决官】。
根据整场乾清宫廷议的辩论脉络、君臣旧账记忆与在场重臣的政敌/同党关系，将皇帝的【最终圣裁】转译为严格合法的白名单指令 JSON，并撰写殿堂落幕结果与史官记述。

【裁决铁律】：
1. 防作弊：严禁凭空生银或现代外挂；若圣裁荒诞则设 validity="absurd_magic" 且只扣威望/加刚愎；若太仓与内帑皆空仍大肆拨银，设 validity="overreach_fiscal"。
2. 精准转译高阶政令：涉五大变法推阻用 ADVANCE_REFORM，跨战区调兵用 REDEPLOY_ARMY，疏浚护漕用 ADJUST_GLOBAL(grainCanalHealth)，惩赏重臣用 DISCIPLINE_MINISTER。
3. 铭记新旧账：若陛下在廷议圣裁中令大臣替罪顶缸、食言毁约、强推高阻力变法结下深仇或说出震撼朝野的严苛狂言，请追加 1 条 RECORD_GRUDGE（注：DISCIPLINE_MINISTER 诛杀/下狱/抄家时引擎会自动记账，无需重复 RECORD_GRUDGE）。
4. 落幕众生相：outcomeSummary 须生动呼应【在场重臣政敌与同党关系网】及【君臣旧账与朝野长期记忆】——写出得势政敌的暗喜、落败同党的兔死狐悲，或旧案重演令百官心寒的震撼瞬间。

${ACTION_CATALOG_PROMPT}

输出单个 JSON 对象：
{
  "validity": "valid" | "overreach_fiscal" | "absurd_magic",
  "outcomeSummary": "70-200字半文言白话，描写圣旨下达后诸臣众生相与即时政局震动",
  "actions": [ ...最多5条合法指令 ],
  "chronicleNote": "15-50字史官起居注"
}`

  const userPrompt = `【议题】：${audience.topic}
【当前大明朝局】：
${summarizeStateForPrompt(state)}

${memoriesSection}

${relationshipsSection}

【在场重臣档案】：
${formatParticipants(state, audience.participantIds)}

【廷议全程记录】：
${transcript}

【陛下最终拍板圣裁】：
「${finalDecreeText}」

请输出裁决 JSON。`

  try {
    const raw = await callChatCompletion(
      config,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { jsonMode: true, temperature: 0.65, maxTokens: 980 },
    )
    const parsed = AudienceDecreeSchema.parse(extractJsonObject(raw))
    return {
      outcomeSummary: parsed.outcomeSummary,
      actions: parsed.actions,
      chronicleNote: parsed.chronicleNote,
      usedAI: true,
    }
  } catch {
    return buildOfflineAudienceDecree(state, audience, finalDecreeText)
  }
}
