import { start, play, pending } from './game.mjs'

// One line per season. Bare words answer the actual pending case, dotted
// words spend a discretionary action. play() validates each choice and budget.
function exLog(seasons) {
  let s = start()
  for (const season of seasons) {
    for (const word of season.split(' ')) {
      const [id, option] = word.split('.')
      s = play(s, option ? ['extra', id, option] : ['decide', pending(s).id, id])
    }
    s = play(s, ['end'])
  }
  if (!s.finished) throw Error('例局尚未完成五季。')
  return s.log
}

// Unused audiences stay unused. No substitute spending or free hires in the control runs.
function exComparison(...names) {
  const add = step => names.map(id => id + '.' + step + ' ').join('')
  return exLog([
    add('seek') + 'transfer prepare wall inner finance.led-fund',
    add('trial') + 'remove hold audit court.palCheck both wait finance.led-audit',
    add('promote') + 'protect repair works both finance.led-market finance.led-store',
    'finance.led-fund finance.led-credit bond wang land pay finance.led-market finance.led-store',
    'finance.led-credit finance.led-fund correct open rest defer both',
  ])
}

let exCache
export function examples() {
  if (!exCache) {
    exCache = [
      {
        name: '同策 · 二人均未征',
        description: '王之臣守辽。冬季先运军粮，春季才开县仓。以下四局政令相同，省下的余暇都留空。',
        log: exComparison(),
      },
      {
        name: '同策 · 只征卢象升',
        description: '秋访卢，冬试乡递，春凭回执转任。对照开仓到户的日子、修堡抽役和样县迁出人数。',
        log: exComparison('lu'),
      },
      {
        name: '同策 · 只征曹变蛟',
        description: '秋访曹，冬借一哨护运，春转任。对照冬粮抵营的日子、秋防哨线和死伤失散人数。',
        log: exComparison('cao'),
      },
      {
        name: '同策 · 卢曹并用',
        description: '各用三次余暇，照付差费。乡递和护运都有人办，再看最初少发的营饷是否仍欠着。',
        log: exComparison('lu', 'cao'),
      },
      {
        name: '怠政 · 宁远兵变',
        description: '先封厂换相，连续缓发粮饷，秋来强夺仓门。翻查营中请饷、断粮和聚哗的先后。',
        log: exLog([
          'seal replace wall none',
          'keep employ requisition wait wait',
          'seize riders eat wait',
          'direct wang wait wait',
          'shelve hold coerce levy wait',
        ]),
      },
      {
        name: '解危 · 粮饷两清',
        description: '即位先发旧饷，冬赈春种，夏授袁崇焕督师。以内帑和商银接济，夏末一度拖欠别镇支出，秋末再查本息和四部交付。',
        log: exLog([
          'yuan.invite xu.seek parallel prepare guard inner finance.led-pay',
          'recuse hold audit both store finance.led-fund finance.led-collect finance.led-market defense.post',
          'xu.trial finance.led-fund protect gun works both finance.led-market finance.led-collect',
          'finance.led-credit finance.led-fund bond yuan land pay finance.led-store finance.led-market',
          'finance.led-credit correct promise rest defer both',
        ]),
      },
    ]
  }
  return structuredClone(exCache)
}
