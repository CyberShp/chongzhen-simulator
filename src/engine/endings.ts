import { REBEL_NODE_LABELS } from './warfare'
import { canServe } from './personnel'
import { formatImperialDate } from './dateUtils'
import { countEnactedReforms } from './reforms'
import type { EndingResult, GameState } from './types'

export function weiRecord(state: GameState): string {
  const wei = state.ministers.wei_zhongxian
  if (wei?.status === 'executed') return '魏忠贤伏诛'
  if (wei?.status === 'imprisoned') return '魏忠贤系狱'
  if (wei?.status === 'dead') return '魏忠贤已故'
  if (state.offices.director_ceremonial === wei?.id && wei?.status === 'active') return '魏忠贤仍掌司礼监印'
  if (wei?.status === 'dismissed') return '魏忠贤革职交印'
  return '魏忠贤不掌司礼监印'
}

function makeEnding(
  state: GameState,
  data: Omit<EndingResult, 'triggeredTurn' | 'dateLabel'>,
): EndingResult {
  return {
    ...data,
    triggeredTurn: state.turn,
    dateLabel: formatImperialDate(state.turn),
  }
}

// The report, simulator and ending must agree even when several fronts fail together.
export function capitalCollapse(state: GameState) {
  const control = state.regions.jingji.control
  const progress = state.rebelCampaign?.nodeProgress ?? 0
  if (state.rebelCampaign?.currentNode === 'beijing_gate' && progress >= 95 && control <= 35) {
    return { cause: 'rebel_gate_breach', reason: `攻城进度 ${progress}%（≥95%），京畿掌控 ${control}（≤35），广宁门失守` } as const
  }
  if (control <= 12) {
    return { cause: 'jingji_fell', reason: `京畿掌控 ${control}（≤12），京师失守` } as const
  }
  if (state.rebelStrength >= 96 && state.regions.central.control <= 10 && control <= 35) {
    return { cause: 'central_rebel_collapse', reason: `寇势 ${state.rebelStrength}（≥96），中原掌控 ${state.regions.central.control}（≤10），京畿掌控 ${control}（≤35），中原防线崩溃` } as const
  }
  if (state.qingPressure >= 95 && state.regions.liaodong.control <= 12) {
    return { cause: 'liaodong_qing_collapse', reason: `清压 ${state.qingPressure}（≥95），辽东掌控 ${state.regions.liaodong.control}（≤12），辽东防线崩溃` } as const
  }
  return null
}

/**
 * Evaluates all 10 endings in priority order.
 * Supports V2.5 6-city rebel siege at beijing_gate and multi-stage reform revival pathways.
 * Returns null if the reign continues.
 */
export function evaluateEndings(state: GameState): EndingResult | null {
  if (state.ending) return state.ending

  const wangPresent = canServe(state.ministers.wang_chengen, state.turn)
  const enactedReforms = countEnactedReforms(state)
  const rebelsAtBeijingGate = state.rebelCampaign?.currentNode === 'beijing_gate'
  // 1. Emperor's health hits 0 -> overworked to death
  if (state.emperor.health <= 0) {
    return makeEnding(state, {
      id: 'die_for_country',
      title: '焦劳崩逝·鞠躬尽瘁',
      subtitle: '即位以来未敢一日安枕，终以身殉',
      templeName: '思宗 · 烈皇帝',
      tier: 'tragic',
      summary:
        '你日夜披览章奏、宵衣旰食，竟在乾清宫御案前油尽灯枯。虽未能尽挽天倾，然临终犹握朱笔，史官叹其“非亡国之君，当亡国之运”。',
      historicalEpitaph: '帝焦劳天下，终殁于案牍之间。朱批未干，社稷犹悬。',
    })
  }

  // 2. Puppet Emperor: Eunuchs or military completely swallow authority
  if (
    state.factions.eunuch.influence >= 92 &&
    state.emperor.prestige <= 18 &&
    state.turn >= 12
  ) {
    return makeEnding(state, {
      id: 'puppet_emperor',
      title: '傀儡天子·政出厂卫',
      subtitle: `${weiRecord(state)}，厂卫专权`,
      templeName: '怀宗 · 愍皇帝',
      tier: 'satire',
      summary:
        '因猜忌文官而一再放权厂卫与骄兵，紫禁城外政令皆由司礼监与边镇截留。你虽端坐龙椅，奏折所见尽是太平颂歌，实已沦为笼中天子。',
      historicalEpitaph: `${weiRecord(state)}。帝寄耳目于近习，威福下移，惜哉。`,
    })
  }

  // 3. Capital collapse condition (Jingji falls, rebels breach Beijing gates, OR catastrophic collapse)
  const capitalCollapsed = capitalCollapse(state)
  if (capitalCollapsed) {
    const node = state.rebelCampaign?.currentNode
    const front = node ? `末次塘报，流寇主锋仍在${REBEL_NODE_LABELS[node]}。` : ''
    const siegeLoss = state.battleReports?.find(r =>
      r.battleId === 'beijing_siege' && r.outcome.victoryTier === 'defeat' && r.turn === state.turn)
    const cause = {
      rebel_gate_breach: '大顺军攻抵京师城下，广宁门洞开。',
      jingji_fell: (siegeLoss ? (node === 'beijing_gate' ? '广宁门一战失利，' : '京畿近郊一战失利，') : '') + '京畿失去掌控，京师失守。',
      central_rebel_collapse: front + '中原防线崩溃，京畿自顾不暇，诏令已难出都门。',
      liaodong_qing_collapse: '辽东防线崩溃，边镇再难调度，朝廷威令尽失。',
    }[capitalCollapsed.cause]
    const breached = capitalCollapsed.cause === 'rebel_gate_breach'
    // 3a. Secret Maritime Escape: 东宁天子 (requires surviving to mid-game & intact southern logistics)
    if (
      state.turn >= 28 &&
      (state.grainCanalHealth ?? 60) >= 40 &&
      state.fiscal.maritimeTradeOpen &&
      state.southernPrep >= 65 &&
      state.westernTech >= 45 &&
      state.flags.sea_escape_ready
    ) {
      return makeEnding(state, {
        id: 'dongning_sea',
        title: '漂洋过海·东宁天子',
        subtitle: '陆上山河已碎，沧海尚留大明衣冠',
        templeName: '海宗 · 靖海皇帝',
        tier: 'secret',
        summary:
          cause + '你果断启用多年经营的东南海商水师，率百官宗室与工匠扬帆东渡东宁（台湾）及南洋。大明自陆权帝国意外转型为海上霸主，留下一段令后世瞠目的沧海传奇。',
        historicalEpitaph: '国势危急，帝遂乘巨舶浮海而东，衣冠礼乐，播于沧溟。',
      })
    }

    // 3b. Southern Ming relocation: 偏安江左·南明续命
    if (
      state.turn >= 28 &&
      (state.grainCanalHealth ?? 60) >= 45 &&
      state.southernPrep >= 70 &&
      state.regions.nanjing.control >= 55 &&
      state.regions.jiangnan.control >= 45
    ) {
      return makeEnding(state, {
        id: 'southern_ming',
        title: '偏安江左·南明续命',
        subtitle: '扛住千古骂名，终保半壁江山',
        templeName: '毅宗 · 康皇帝',
        tier: 'bittersweet',
        summary:
          cause + '你顶着满朝清议，凭借先前整备的漕运水师，毅然南迁金陵。朝廷凭借长江天险与江南财赋稳住阵脚，大明正朔得以延绵百载。',
        historicalEpitaph: '时议皆以南迁为讳，帝独忍辱决断，保江左半壁，犹胜于烬。',
      })
    }

    // 3c. Hollow Court satire ending: 众正盈朝·诸臣误我
    if (
      state.factions.donglin.influence >= 62 &&
      state.factions.donglin.satisfaction >= 58 &&
      state.fiscal.taicang <= 25 &&
      !state.fiscal.commercialTaxActive
    ) {
      return makeEnding(state, {
        id: 'hollow_court',
        title: '众正盈朝·诸臣误我',
        subtitle: '太仓无一钱，朝堂尽君子',
        templeName: '思宗 · 端皇帝',
        tier: 'satire',
        summary:
          cause + '太仓告罄，阁臣仍在争论祭天仪轨与东林名节。廷议散去，独留你在空殿仰天长叹：“朕非亡国之君，诸臣皆亡国之臣！”',
        historicalEpitaph: '满朝皆以正人君子自居，而国库如洗、边军呼庚癸。国事至此，徒托空言。',
      })
    }

    // 3d. Heroic Last Stand: 君王死社稷
    if (state.emperor.prestige >= 68 && state.peopleMorale >= 52) {
      return makeEnding(state, {
        id: 'die_for_country',
        title: breached ? '君王死社稷·血战德胜门' : '君王死社稷·誓守神京',
        subtitle: '天子守国门，不降不走，以身殉国',
        templeName: '烈宗 · 武毅皇帝',
        tier: 'tragic',
        summary: cause + (breached
          ? `你拒绝劝降、亦不忍独活，亲披御甲登城督战，与${wangPresent ? '王承恩及' : ''}残余忠勇之士力战德胜门至最后一刻。虽未能挽狂澜于既倒，然“天子守国门，君王死社稷”之气节震铄古今。`
          : '你谢绝南行之议，亲披御甲，誓与社稷共存亡。最后一道勤王诏再无回音，遂以身殉国。'),
        historicalEpitaph: breached ? '京师既陷，帝亲擐甲胄死战城头，百世之下，犹凛凛有生气。' : '帝不肯去，终以身殉社稷。',
      })
    }

    // 3e. Canonical Historical Tragedy: 自挂东南枝
    return makeEnding(state, {
      id: 'jingshan_tree',
      title: '自挂东南枝·煤山绝响',
      subtitle: wangPresent ? '鸣钟无人至，独留王承恩相伴景山' : '鸣钟无人至，孤身登景山',
      templeName: '毅宗 · 烈皇帝',
      tier: 'tragic',
      summary: cause + '宫中鸣钟，竟无一官赴朝。' +
        `你${wangPresent ? '与忠仆王承恩' : '独自'}登上景山，在老槐树下留下血书：“任贼分裂朕尸，勿伤百姓一人。”大明国祚至此黯然落幕。`,
      historicalEpitaph: '夙夜焦劳，终登煤山。遗诏犹念百姓，读史者未尝不掩卷长叹。',
    })
  }

  // 4. Mid-game / Late-game Special Triumph: 大明议和·澶渊重演 (must actively pursue secret peace while Qing still threatens)
  if (
    state.secretPeaceActive &&
    state.qingPressure >= 18 &&
    state.peaceProgress >= 85 &&
    state.rebelStrength <= 22 &&
    state.turn >= 36 &&
    state.regions.jingji.control >= 60 &&
    !rebelsAtBeijingGate
  ) {
    return makeEnding(state, {
      id: 'chanyuan_peace',
      title: '大明议和·澶渊重演',
      subtitle: '背负骂名签下关外密约，换得中原肃清',
      templeName: '毅宗 · 睿皇帝',
      tier: 'bittersweet',
      summary:
        '你顶住千夫所指与东林清议的滔天骂名，果断与关外达成停战岁币密约，腾出全部精锐与军饷一举扫平中原流寇、休养生息。史书虽讥你“屈膝议和”，百姓却终得十年免于兵燹。',
      historicalEpitaph: '忍辱以全社稷，效澶渊之旧盟。清议哗然，而黎庶始得安枕。',
    })
  }

  // 5. Survival past 1644 (Turn 67+) or full 80 turns -> Evaluate Victory / Regime Branch!
  const reached1644Milestone = state.turn >= 67
  const reachedMaxTurn = state.turn >= state.maxTurns

  if (reached1644Milestone) {
    const imprisonedCount = Object.values(state.ministers).filter((m) => m.status === 'imprisoned').length

    // 5a. Iron-fist Hongwu Reborn: 太祖附体·洪武再世 (checked before generic revival for high-terror runs!)
    if (
      state.emperor.suspicion >= 68 &&
      state.emperor.prestige >= 66 &&
      (state.executedMinisterNames.length >= 3 ||
        state.executedMinisterNames.length + imprisonedCount >= 5) &&
      state.chillingEffect >= 58 &&
      state.qingPressure <= 55 &&
      state.rebelStrength <= 45
    ) {
      return makeEnding(state, {
        id: 'hongwu_reborn',
        title: '太祖附体·洪武再世',
        subtitle: '“尔等莫不是忘了剥皮实草的祖制？”',
        templeName: '烈宗 · 威武皇帝',
        tier: 'secret',
        summary:
          '你彻底抛弃温和清议，以雷霆酷烈之手抄尽贪官勋贵、血洗党争温床，虽令百官每日上朝如赴刑场、人人自危，却硬生生把将倾的大明从鬼门关拽了回来。士林私下颤栗称你为“洪武再世”。',
        historicalEpitaph: '严刑峻法，诛锄权贵如刈草芥。百官股栗而不敢欺，社稷竟赖以再安。',
      })
    }

    // 5b. Evaluate Grand Revival vs dedicated Western Modernization so generalist reforms earn 崇祯中兴
    const classicRevival =
      state.qingPressure <= 35 &&
      state.rebelStrength <= 25 &&
      state.peopleMorale >= 60 &&
      state.fiscal.taicang >= 60 &&
      !rebelsAtBeijingGate
    const reformRevival =
      enactedReforms >= 3 &&
      state.qingPressure <= 45 &&
      state.rebelStrength <= 35 &&
      state.peopleMorale >= 52 &&
      (state.grainCanalHealth ?? 70) >= 50 &&
      !rebelsAtBeijingGate

    const dualWesternReforms =
      state.reforms?.western_firearms?.status === 'enacted' &&
      state.reforms?.maritime_trade?.status === 'enacted'
    const meetsWesternBase =
      state.peopleMorale >= 40 &&
      ((state.westernTech >= 88 &&
        state.fiscal.maritimeTradeOpen &&
        state.qingPressure <= 45 &&
        state.rebelStrength <= 35) ||
        (dualWesternReforms &&
          state.westernTech >= 84 &&
          state.qingPressure <= 48 &&
          state.rebelStrength <= 38))
    const dedicatedWesternPath =
      state.mandate === 'western_enlightenment' ||
      (Boolean(state.flags.tiangong_foundry_built) &&
        (state.externalPowers?.macauGuns ?? 0) >= 60 &&
        state.westernTech >= 92) ||
      !classicRevival

    if (meetsWesternBase && dedicatedWesternPath) {
      return makeEnding(state, {
        id: 'western_modernization',
        title: '西学东渐·火器维新',
        subtitle: '红夷巨炮护山河，大明提前推开近代化之门',
        templeName: '文宗 · 宪皇帝',
        tier: 'triumph',
        summary:
          '你力排众议重用徐光启、宋应星一脉，冲破守旧阻力完成西学火器与开海通商变法。小冰河寒冬渐退之际，装备新式火器与近代税制的大明帝国傲然屹立于东方，改写了整个东亚历史。',
        historicalEpitaph: '采泰西之长技，开海贸以富国。历十七年危局而不坠，反启中兴新运。',
      })
    }

    // 5c. Grand Revival: 崇祯中兴·再造大明 (classic triumph OR multi-stage reform revival!)
    if (classicRevival || reformRevival) {
      return makeEnding(state, {
        id: 'chongzhen_revival',
        title: reformRevival && !classicRevival ? '变法中兴·再造大明' : '崇祯中兴·再造大明',
        subtitle:
          reformRevival && !classicRevival
            ? `力行 ${enactedReforms} 项帝国新政，以制度革新打破亡明死结`
            : '熬过小冰河严冬，重开大明盛世新章',
        templeName: '兴宗 · 圣毅皇帝',
        tier: 'triumph',
        summary:
          reformRevival && !classicRevival
            ? `面对百年未遇的天灾、党争与双线死局，你顶住既得利益集团的疯狂反扑，先后落地 ${enactedReforms} 项根本变法并稳守大运河漕运命脉。崇祯十七年春，京师不再鸣亡国之钟，而闻新政中兴之鼓。`
            : '面对百年未遇的天灾、党争与双线死局，你以惊人的战略定力开源节流、平抑党争、信赏必罚，终于熬过最凛冽的小冰河寒冬，平定流寇、稳固辽疆。崇祯十七年春，京师不再鸣亡国之钟，而闻中兴之鼓。',
        historicalEpitaph: '当百六之危运，定倾扶危，整饬纪纲。大明中兴，实自毅宗始。',
      })
    }
  }

  // 6. Reached Turn 80 (崇祯二十年) -> Graceful resolution based on state
  if (reachedMaxTurn) {
    const survivedStrong =
      (state.qingPressure <= 55 && state.rebelStrength <= 50 && state.peopleMorale >= 48) ||
      (enactedReforms >= 3 &&
        state.qingPressure <= 60 &&
        state.rebelStrength <= 55 &&
        state.peopleMorale >= 44)
    if (survivedStrong) {
      return makeEnding(state, {
        id: 'chongzhen_revival',
        title: '崇祯中兴·续命百年',
        subtitle: '挺过甲申大劫，大明江山终得喘息',
        templeName: '兴宗 · 毅皇帝',
        tier: 'triumph',
        summary:
          '至崇祯二十年，小冰河严寒渐消，你虽历经无数惊涛骇浪与艰难取舍，终究守住了紫禁城与九州版图。大明积弊未尽除，但最黑暗的二十年已被你亲手熬过。',
        historicalEpitaph: '历二十载险阻而不倾，虽未臻汉唐之盛，亦足以称守成中兴之主矣。',
      })
    }
    return makeEnding(state, {
      id: 'southern_ming',
      title: '残山剩水·苦撑待变',
      subtitle: '虽未亡于甲申，然天下疮痍难复',
      templeName: '毅宗 · 思皇帝',
      tier: 'bittersweet',
      summary:
        '你苦撑二十载终未重演煤山悲剧，然而连年征战与党争耗尽了帝国元气，北疆对峙、中原疲敝。后世史家感叹：你已拼尽一己之力，将大明多拖了半个世纪。',
      historicalEpitaph: '二十年苦心焦思，仅保危局不坠，盖天命与人事交困若此。',
    })
  }

  return null
}
