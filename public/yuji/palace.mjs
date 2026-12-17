// 本局的簿册、担保和对话均为拟案。卷次只标明史事的出处。
const palHistory = volume => 'https://zh.wikisource.org/wiki/明史/卷' + volume
const palChoice = (id, label, desc, disabled) => disabled ? { id, label, desc, disabled } : { id, label, desc }
const palVoice = (name, text) => ({ name, text })
const palLimit = value => Math.max(0, Math.min(100, value))
const palHandover = ['印信', '底册', '旧稿', '经手人']

export function newCourt() {
  return {
    seal: 78, chief: '黄立极', handover: 4, oldBond: false,
    factory: '魏忠贤', secretary: '王体乾', wei: '秉笔兼督东厂',
    cui: '兼掌两署', circle: 12, guards: false, tip: false, ministryDue: false,
    witness: '在署', register: '节略', separate: false, pledged: false,
    rush: false, backlog: false, work: 0, joint: '', finding: '', rulings: {}, closed: 0,
  }
}

// 委任只及该差。原班、接手者、印在库中三种情形各自计算。
// 科道另从部外取册的办法不依赖厂印，查获旧稿也不能代签今日的领讫单。
function palAgency(c) {
  if (c.factory === '封存') return [0, 0]
  if (c.factory === '魏忠贤') return [c.separate ? 0.7 : 0.9, Math.min(1, 0.5 + c.circle / 24)]
  return [0.8, ['散去', '拘押', '停差'].includes(c.witness) ? 0.4 : c.register === '原底' ? 0.9 : 0.65]
}

function palDays(c) {
  const efficiency = c.chief === '黄立极' ? 1 : 1.1
  const capacity = 12 * (0.5 + c.handover * 0.125) * efficiency
  const work = 6 + c.work + (c.rush ? 0 : 8 + (c.backlog ? 4 : 0))
  return Math.ceil(10 * work / capacity)
}

export function palaceEffects(s) {
  const c = s.court
  const [share, reach] = palAgency(c)
  const power = Math.round(palLimit(c.seal) * share * reach)
  const check = c.separate
  const office = c.handover >= 3 && !c.ministryDue
  const cosign = c.joint === '首辅具保' || (check && c.cui !== '兼掌两署' && c.joint !== '内旨催发')
  return {
    days: palDays(c), check, power, chief: c.chief, wei: c.wei,
    support: Number(office) + Number(cosign && c.joint !== '撤保'),
  }
}

function palGate() {
  return {
    id: 'palaceGate', tag: '内廷', title: '先帝的耳目，今夜还用谁？',
    author: '王体乾', office: '司礼监掌印',
    body: '即位礼毕，宫门已换了值。王体乾捧来两匣文书，内一匣是给皇帝看的节略，另一匣封着东厂的原报。两匣上的字，出自同一只手。',
    question: '新君第一夜，原报由谁送到御前？',
    voices: [
      palVoice('王体乾', '宫门凭陛下的符牌开闭。厂里那些人，认得的却是魏公公手里的印。'),
      palVoice('近侍', '臣能替陛下守这道门。匣里少了哪一页，得问那位缮写的书手。'),
    ],
    choices: [
      palChoice('retain', '照旧递报，仍用魏忠贤', '原班在岗，催办最快。谁被查，厂里也最先知道。'),
      palChoice('parallel', '留魏，另命科臣取证', '军前收单另递，能同兵部名册对验。东厂不得独揽核报，旧档仍在魏手里。'),
      palChoice('transfer', '收厂印，留书手交原底', '另派内官署厂。许照抄者免连坐，换得原底。魏仍秉笔，王体乾仍掌印。'),
      palChoice('seal', '封厂库，撤魏与旧值房', '连秉笔差也撤。旧人不得借厂印行事，内廷得另找识得卷宗的人。'),
    ],
    history: '《明史》卷305记魏忠贤秉笔、督东厂，王体乾掌印。两匣文书为拟案。',
    source: palHistory(305),
  }
}

function palDesk(s) {
  const c = s.court
  return {
    id: 'palaceDesk', tag: '阁务', title: '首辅请去，留下半纸票稿',
    author: '黄立极', office: '内阁首辅',
    body: '黄立极的乞休疏下压着一张未发的票稿。下半张空白，原来约好联署的人，要看首辅的名字落在哪里。阁中还有八工日旧件，边赏拟票另需六工日。',
    question: '是让黄立极办完，还是由同在阁中的施凤来接笔？',
    voices: [
      palVoice('黄立极', '各部肯在旧稿上画押，因臣认得每一笔是谁许下的。今日便走，谁肯替臣认账？'),
      palVoice('施凤来', c.factory === '魏忠贤' ? '臣也在厂臣的旧稿上署过名。陛下若要翻旧案，臣请把当日的原稿一并呈上。' : '厂印虽收，崔呈秀还管兵部。臣可以把赏边排在前头，不能替部里出一文银子。'),
    ],
    choices: [
      palChoice('stay', '留黄立极，旧稿照行', '依次约十二日拟成。既有联署能用，黄也要为旧稿答辩。'),
      palChoice('replace', '黄今日去，施凤来居首', '即日改排次序。四项未交，照排约二十二日。另花一次余暇可提至案首。'),
      palChoice('prepare', '黄先交三项，再由施接手', '印信、底册、旧稿交清，照排约十三日。须许黄日后先答辩再议处。'),
    ],
    history: '《明史》卷306记黄立极、施凤来同在阁中。起居、交割和工日为本局推演。',
    source: palHistory(306),
  }
}

function palCui(c) {
  return {
    id: 'palaceCui', tag: '回避', title: '弹劾崔呈秀的疏，发给谁查？',
    author: '杨所修等', office: '科道',
    body: '第一封弹章指向崔呈秀。他掌兵部，又兼左都御史。若照常发下，兵部交出旧日军功册，都察院核看，末了两道公文都得送进崔宅。' +
      (c.factory === '魏忠贤' ? '魏忠贤遣人问，是否照旧先取节略。' : '厂印换了去处，部院两颗印却一颗也没动。'),
    question: '兵部还得调兵。先收哪一颗印？',
    voices: [
      palVoice('崔呈秀', '臣若去兵部，交代总得有日子。关外一日三报，谁来签发？'),
      palVoice('给事中', '请只教崔大人交出都察院的印。让他写一份答辩，莫让他再写一份勘结。'),
    ],
    choices: [
      palChoice('keep', '暂留两印，限崔自陈', '兵部照旧运转。崔可以辩白，两署相同的供词仍只算一份。'),
      palChoice('recuse', '交都察院印，留兵部办军务', '都察院另派人取副册，交割占四工日。崔仍能接触兵部经手人。'),
      palChoice('remove', '两印俱交，解任听勘', '兵部由侍郎署理，旧稿待交。若再下令追逮魏，也将一并追逮崔。'),
    ],
    history: '《明史》卷306记崔呈秀兼领两印，遭劾、去位，后奉逮命自缢。军功册为拟案。',
    source: palHistory(306),
  }
}

// 追逮令发出时谁能先看见，取决于这一刻的职掌。事后收印无法撤回已走漏的消息。
function palTip(c) {
  return c.secretary === '王体乾' || c.wei !== '停差'
}

function palWei(c) {
  const active = c.factory === '魏忠贤'
  return {
    id: 'palaceWei', tag: '言路', title: '钱嘉征列十罪，请读原疏',
    author: '钱嘉征', office: '嘉兴贡生',
    body: '疏中有一款说魏忠贤掩人边功。' + (c.register === '原底'
      ? '当日交出的底册中，有一处名次被挪过。改笔旁未署名。'
      : '送到案头的节略只说边功“已经勘明”，没有经手人姓名。') +
      (active ? '魏托信邸旧人徐应元求见。' : '魏已不能凭厂印调卷，仍有人替他向内廷探听口风。'),
    question: '还有旧案未问。魏去留何处？',
    voices: [
      palVoice('钱嘉征', '功次若可凭一人改易，边将下回立了功，先去报谁的门？'),
      palVoice(c.secretary, '若要对质，便把人留在京里。路上先听到拿人的风声，未必等得到缇骑。'),
    ],
    choices: [
      palChoice('employ', active ? '仍令督厂，限其呈册' : '还魏厂印，命其呈册', '借旧人追索发文。此谕只及督厂一差，原册真伪仍须外证。'),
      palChoice('hold', '停魏诸差，留京候讯', '隔开经手人。能再问魏，言官也会追问迟迟不结的缘由。'),
      palChoice('pursue', '安置凤阳，再发追逮令',
        (palTip(c) ? '旧人能先见逮令。未另派人护送，魏恐自尽。' : '魏与王体乾都已离开值房，逮令有望先到。') +
        (c.cui === '解任待勘' ? '崔也在逮令之内。' : '崔未列入逮令。')),
    ],
    history: '《明史》卷305记先劾崔，后有钱嘉征十罪疏。原轨魏被安置凤阳，闻追逮命，至阜城自缢。',
    source: palHistory(305),
  }
}

function palRegister(c, trust) {
  const alive = c.wei !== '已故'
  const review = trust < 40 ? '守约不足四十，须另请见证，共占八工日。' : '听取自陈，另占四工日。'
  return {
    id: 'palaceRegister', tag: '核卷', title: alive ? '一名书手的条件' : '魏死后，谁来认这笔字？',
    author: '刑部会同都察院', office: '覆核旧案',
    body: (alive ? '辩词送到了。魏说名次是照部里的来文抄的。' : '阜城送来死讯。刑部划去了问魏的一行，余下三名书手。') +
      (c.register === '原底' ? '底册还在，写字的人却怕一认笔迹就被当作改名的主谋。' : '一名旧书手托家人传话，说他知道改名的那页夹在哪一卷。') +
      (c.oldBond ? '黄立极还留有当初议稿的副本。' : ''),
    question: c.pledged ? '照抄免坐的旧诺，今日作不作数？' : '先给书手哪一句准话？',
    voices: [
      palVoice('书手家属', '他抄了六年，十张里总有八张是奉命。若凭笔迹拿人，谁还敢把笔认下来？'),
      palVoice('刑部郎中', '照抄是一层，改名又是一层。请准分开问。'),
    ],
    choices: [
      palChoice('protect', '照抄免坐，改名者另问', review + '由经手人指认原底，日后若按名册一概追究，便是失信。'),
      palChoice('seize', '先拘全房，封存口供', '魏可联络的旧人减半，也会失去自愿认笔的人。' + (c.pledged ? '此举将违背免坐诺言。' : c.oldBond ? '黄立极可凭旧稿指卷。' : '失去的原底将难以找回。')),
      palChoice('defer', '先准军报通行，缓问旧案', '旧班可照常办差。缺的底册不补，已有的保结仍然算数。'),
    ],
    history: '改动功次、书手请保及家属答话均为拟案。原轨元年正月戮魏、崔尸，定逆案在二年正月。',
    source: palHistory(23),
  }
}

function palGuarantee(c) {
  return {
    id: 'palaceGuarantee', tag: '联署', title: '一张军令，谁肯把名字写在末尾？',
    author: c.chief, office: '内阁具题',
    body: '兵部催发关外军令。户部郎中把笔搁下，说是准今日的开支可以，若叫他连先前的军功、欠饷一道认下，请先罢他的官。' +
      (c.oldBond ? '黄立极递来当初的副稿，称只许过核数，没许过销账。' : '阁中翻出旧票，末行只写了“如议”。'),
    question: '四部要协力，旧账的责任归谁？',
    voices: [
      palVoice(c.chief, '臣可具结。若将来查出旧稿有误，陛下肯许臣当面分说么？'),
      palVoice('户部郎中', '今日谁领，臣按册签。去年的账，请仍向去年画押的人问。'),
    ],
    choices: [
      palChoice('bond', '首辅具结，四部先会签', '未交清旧稿也有人联保。秋后若实证改笔，首辅须撤保听问。'),
      palChoice('split', '新旧分卷，逐部另签', '科臣另核，分卷多费四工日。若崔还兼掌两署，须让出都察院这一路。'),
      palChoice('direct', '只发内旨，留各部异议', '军令移到案首，原先的急件积到下季。部臣保留异议，不替旧账联署。'),
    ],
    history: '四部署名是本局拟案。袁崇焕论复辽，确有各部转饷、备械、用人、选将相应之请。',
    source: palHistory(259),
  }
}

function palProof(c) {
  return c.register === '原底' && c.separate
}

function palReckon(c) {
  const proved = palProof(c)
  return {
    id: 'palaceReckon', tag: '覆审', title: '还将士的功名，还是先定一张名单？',
    author: '刑部、大理寺', office: '会审复奏',
    body: (proved ? '原底与关外另报的功册对上了。原列在前的两名军士被人移到了末尾。两册能证改名，不能证是谁授意。'
      : c.register === '原底' ? '手里有涂改过的原册，却缺军前另报的原次。只凭这一册，还分不清是更正还是冒替。'
        : '原底未获。众人说法相同，追问来历，都指向同一张节略。') +
      (c.joint === '首辅具保' ? c.chief + '带着夏日的保结，已候在阶下。' : '') +
      (c.factory === '魏忠贤' ? '魏仍能取阅厂中供状。' : ''),
    question: '先裁到哪一步？',
    voices: [
      palVoice('大理寺卿', '军士的名字可以照册改回。把谁的名字填进罪案，得另有证据。'),
      palVoice('给事中', '再缓一季，旧人还在署，告状的人却要回营了。'),
    ],
    choices: [
      palChoice('correct', '改回功次，主使另审', '只更正已经互证的两名军士。旧赏另候核销。' + (c.joint === '首辅具保' ? '首辅交出原稿，暂撤联保。' : ''), proved ? '' : c.witness === '拘押' && c.register !== '原底' ? '旧吏已拘，无人认卷。此路不通。' : '须同时取得原底与军前另报。可在余暇中补查。'),
      palChoice('sweep', '按旧署名一并停差', '撤下魏、崔尚存的差遣，首辅回避。' +
        (c.pledged ? '牵连书手，守约减十二。' : '只据署名停差，日后仍可申诉。') +
        (c.oldBond ? '未听黄立极申辩，守约另减五。' : '')),
      palChoice('shelve', '封卷待查，现任照旧', '保住当下办事班底。改名之诉未结，具保人仍负有答复之责。'),
    ],
    history: '此处只结本局两名军士的功次。原轨至崇祯二年正月才定逆案。',
    source: palHistory(23),
  }
}

export function palaceCases(s) {
  switch (s.turn) {
    case 1: return [palGate(), palDesk(s)]
    case 2: return [palCui(s.court), palWei(s.court)]
    case 3: return [palRegister(s.court, s.trust)]
    case 4: return [palGuarantee(s.court)]
    case 5: return [palReckon(s.court)]
    default: return []
  }
}

function palPromise(c) {
  c.pledged = true
  c.register = '原底'
  c.witness = '具结'
}

function palBreach(s) {
  const c = s.court
  if (!c.pledged) return ''
  c.pledged = false
  s.trust = palLimit(s.trust - 12)
  c.seal = palLimit(c.seal - 6)
  return '照抄免坐的诺言已破。书手家属把那纸保结送到了科里，守约减十二，宫中皇命效力减六。'
}

function palSetGate(c, choice) {
  if (choice === 'retain') return '魏忠贤奉旨续督东厂，王体乾仍掌印。今日的急件有人催，查厂里的事却仍须经厂里转报。'
  if (choice === 'parallel') {
    c.separate = true
    return '魏照旧办差，科臣另向军前索收单。两路可比对，此后不能靠厂里一纸结报销账。'
  }
  if (choice === 'transfer') {
    c.factory = '内官署理'
    c.wei = '只留秉笔'
    palPromise(c)
    return '厂印当面交清。书手收下免坐的谕帖，交出军功原底。魏还能过目章奏，不能凭旧交发厂令。'
  }
  c.factory = '封存'
  c.wei = '停差'
  c.witness = '散去'
  c.register = '未获'
  return '厂印已入库，魏停差。掌印仍是王体乾。守门人拦下了求见的旧吏，也把认得卷号的人拦在门外。'
}

function palSetDesk(c, choice) {
  if (choice === 'stay') return '黄立极照旧领阁务，旧联署继续有效。所发仅是票稿，库银仍由各部核放。'
  c.chief = '施凤来'
  c.oldBond = choice === 'prepare'
  c.handover = c.oldBond ? 3 : 0
  const handover = c.oldBond ? '黄立极留下三项和一纸申辩，书手还须点交。' : '黄立极退朝，四项皆待交割。'
  return handover + '施凤来可重排先后。眼下新进大案约' + palDays(c) + '日拟成，已经发走的旧票仍然有效。'
}

function palSetCui(c, choice) {
  if (choice === 'keep') return '崔呈秀具疏自辩。兵部与都察院各交一份抄本，连漏抄的一个字也相同。'
  if (choice === 'recuse') {
    c.cui = '仅掌兵部'
    c.separate = true
    c.work += 4
    return '崔呈秀交出都察院印。兵部的调令照走，查验另由御史向关外取证。'
  }
  c.cui = '解任待勘'
  c.ministryDue = true
  return '两印分别交署理官。崔呈秀归里，侍郎先接兵部急报。旧件还得等人认领。'
}

function palSetWei(c, choice) {
  if (choice === 'employ') {
    c.factory = '魏忠贤'
    c.wei = c.wei === '停差' || c.wei === '只督东厂' ? '只督东厂' : '秉笔兼督东厂'
    if (c.register === '未获') c.register = '节略'
    return '魏领了厂印。旧人肯替他催文移，问到改名的笔迹，送来的却仍是抄本。'
  }
  if (c.factory === '魏忠贤') c.factory = '内官署理'
  if (choice === 'hold') {
    c.wei = '留京候讯'
    return '魏留京听勘，不许再到值房。' + (c.factory === '封存' ? '厂印仍在库中。' : '厂中另有人署理。') + '书手的安危另议。'
  }
  c.tip = palTip(c)
  c.wei = '发往凤阳'
  return '安置诏已先发，追逮令在后。' + (c.tip ? '旧人已经看见了逮令。若要留人对质，本季尚能补派护送。' : '两处值房已换人。追逮令密封发出。')
}

function palSetRegister(s, choice) {
  const c = s.court
  if (choice === 'protect') {
    c.work += s.trust < 40 ? 8 : 4
    const kept = c.pledged
    palPromise(c)
    if (kept) s.trust = palLimit(s.trust + 6)
    return (kept ? '书手见当初的保结仍算数，肯当面认字。守约增六。' : '凭免坐谕帖，书手指出夹在旧卷中的原底。') +
      (palProof(c) ? '可以同关外另册核对。' : '还差一份独立的军前名册。')
  }
  if (choice === 'seize') {
    c.witness = '拘押'
    c.circle = Math.floor(c.circle / 2)
    if (c.oldBond && c.register !== '原底') {
      c.register = '原底'
      return '书手收押。黄立极拿着交阁时保留的副稿，指给刑部看卷号，这才从旧库寻回原底。' + palBreach(s)
    }
    return '书手分房收押。三人供词都说奉命照抄，却没人再肯指认改笔。' + palBreach(s)
  }
  return '旧案封签暂存，今日军报照发。若没有两路凭据，到秋后仍不能改回功次。'
}

function palSetGuarantee(c, choice) {
  if (choice === 'bond') {
    c.joint = '首辅具保'
    return c.chief + '写明，若当初的军功册有误，由他呈上原稿答辩。各部这才肯在新令上署名。'
  }
  if (choice === 'split') {
    c.joint = '新旧分卷'
    c.separate = true
    c.work += 4
    const recused = c.cui === '兼掌两署'
    if (recused) c.cui = '仅掌兵部'
    return (recused ? '崔呈秀交出都察院印。' : '') + '科臣按新案验收单，旧欠另存。各部得以分开签押，旧稿仍待对质。'
  }
  c.joint = '内旨催发'
  c.rush = true
  return '内旨先行，阁中将新令调到案首。各部留下异议，旧件延到秋日。'
}

function palSetReckoning(s, choice) {
  const c = s.court
  if (choice === 'correct') {
    c.finding = '改回二人功次，另查主使'
    const wasBound = c.joint === '首辅具保'
    if (wasBound) c.joint = '撤保'
    return '两名军士复列原次。' + (wasBound ? c.chief + '按保结交稿，暂不再为诸部联保。' : '') +
      '奖银仍要另开解票。改笔出自谁的授意，留案再查。'
  }
  if (choice === 'sweep') {
    c.finding = '依署名停差，功次未结'
    const chief = c.chief
    c.chief = '阁臣代署'
    c.handover = 0
    c.joint = '撤保'
    if (c.factory === '魏忠贤') c.factory = '封存'
    if (c.wei !== '已故' && c.wei !== '在押') c.wei = '停差'
    if (c.cui === '兼掌两署' || c.cui === '仅掌兵部') c.cui = '解任待勘'
    c.witness = '停差'
    if (c.oldBond) s.trust = palLimit(s.trust - 5)
    return chief + '回避，阁中暂由余员代署。军士的控词还压在卷底，倒添了十余份自辩。' +
      (c.oldBond ? '黄立极未及答辩便遭追究，守约减五。' : '') + palBreach(s)
  }
  c.finding = '留卷未决，原班办事'
  return '两名军士领到的是来年再候的批文。' + (c.joint === '首辅具保' ? '首辅的保结随案留存。' : '军令照发，谁挪了功次，仍无人作答。')
}

export function palaceAct(s, id, choiceId) {
  const c = s.court
  if (Object.hasOwn(c.rulings, id)) return '此案已有朱批。'
  const current = palaceCases(s).find(item => item.id === id)
  const choice = current?.choices.find(item => item.id === choiceId)
  if (!choice || c.closed >= s.turn) return '此刻无此项可议。'
  if (choice.disabled) return choice.disabled
  c.rulings[id] = choiceId
  switch (id) {
    case 'palaceGate': return palSetGate(c, choiceId)
    case 'palaceDesk': return palSetDesk(c, choiceId)
    case 'palaceCui': return palSetCui(c, choiceId)
    case 'palaceWei': return palSetWei(c, choiceId)
    case 'palaceRegister': return palSetRegister(s, choiceId)
    case 'palaceGuarantee': return palSetGuarantee(c, choiceId)
    case 'palaceReckon': return palSetReckoning(s, choiceId)
  }
}

export function palaceEnd(s) {
  const c = s.court
  if (c.closed >= s.turn) return []
  c.closed = s.turn
  const news = []
  if (s.turn === 1) {
    news.push('入夜，有人持旧牌来取原报。近侍认得来人，仍隔门请他回去换新符。' +
      (c.register === '原底' ? '书手照保结交来了另册。' : '守住宫门的人却不知旧档藏在哪一格。'))
  }
  if (c.wei === '发往凤阳') {
    const pursueCui = c.cui === '解任待勘'
    const secured = c.guards || !c.tip
    c.wei = secured ? '在押' : '已故'
    if (pursueCui) c.cui = secured ? '在押' : '已故'
    news.push(secured
      ? (c.guards ? '押送官缴回收管文书，' : '值房未漏风声，缇骑先到，') + '魏已在押。' + (pursueCui ? '崔呈秀另案收押，两人尚可分别问讯。' : '')
      : '魏忠贤在阜城先闻逮命，自缢而死。' + (pursueCui ? '崔呈秀也在追逮之列，闻讯自尽。' : '崔呈秀未遭追逮，仍可讯问。'))
  } else if (c.ministryDue) {
    news.push('署理侍郎收齐兵部旧稿。今后的军令有人签发，旧署名仍归崔呈秀。')
    c.ministryDue = false
    if (c.cui === '解任待勘') c.cui = '解任'
  }
  if (c.factory !== '魏忠贤') c.circle = Math.floor(c.circle * 0.75)
  if (c.handover < 4 && c.chief !== '阁臣代署') {
    news.push('阁中依次交清' + palHandover[c.handover] + '。' + (c.handover === 3 ? '四项已齐。' : '余件续交。'))
    c.handover++
  }
  if (c.rush) news.push('前案让出了日子。下季阁中另积四工日待办，已签的发运日不改。')
  c.backlog = c.rush
  c.rush = false
  c.work = 0
  return news
}

// 阁中能自行核交一项。厂中旧人可另觅值房底稿，须有一半以上的执行能力。
function palNextHand(s) {
  return Math.min(4, s.court.handover + 1 + Number(palaceEffects(s).power >= 50))
}

// 余暇只由外层引擎扣减。行动条件随每一次朱批重新核对。
export function palaceActions(s) {
  const c = s.court
  if (c.closed >= s.turn) return []
  const list = []
  if (c.rulings.palaceDesk && c.chief !== '阁臣代署') {
    if (!c.rush) {
      const days = palDays({ ...c, rush: true })
      list.push(palChoice('palRush', '先拟新到的军务', '本季新批由' + palDays(c) + '日缩到' + days + '日。已发文书不改，下季多积四工日。'))
    }
    if (c.handover < 4) {
      const next = palNextHand(s)
      const help = next - c.handover === 2 ? '厂中可助查一项。' : c.handover < 3 ? '厂印公权不足五十，阁中独办。' : ''
      list.push(palChoice('palDeskHand', '召两房当面交割', help + '补交' + palHandover.slice(c.handover, next).join('、') + '。新案拟票约' + palDays({ ...c, handover: next }) + '日。'))
    }
  }
  if (!c.rulings.palaceGate || c.finding) return list
  if (!c.separate) {
    list.push(palChoice('palCheck', '科臣另取军前副册', '太仓付一万两，另查收单与兵部名册。仅供比勘，不能代军士签领。', s.money.treasury < 1 ? '太仓不足一万两' : ''))
  }
  if (c.witness === '散去') {
    list.push(palChoice('palSeek', '按旧值簿访回书手', '找回识得卷号的人，只许入署。是否保他免坐，得另有明旨。'))
  } else if (c.register !== '原底' && c.witness !== '拘押') {
    list.push(palChoice('palPledge', '给书手免坐谕帖', '许照抄者免责，换取军功原底。日后若按署名一概追究，书手可持帖自辩。'))
  }
  if (c.factory === '魏忠贤') {
    list.push(palChoice('palRecall', '收回厂印，另派内官', '只换东厂经手。司礼监原有差遣不动，旧人仍在。'))
  } else if (c.factory === '封存') {
    list.push(palChoice('palReopen', '开库，另派内官署厂', '重启京内的办差渠道。经手人若散去，暂时只能动用一部分。'))
  }
  if (c.secretary === '王体乾' && !c.rulings.palaceRegister) {
    list.push(palChoice('palPetition', '命王体乾回避阅疏', '另员署司礼监印。' +
      (c.witness === '散去' ? '可查卷号，仍须另找经手人。' : '对照收发簿取原底，不能替代军前副册。')))
  }
  if (s.turn === 2 && c.wei === '发往凤阳' && c.tip && !c.guards) {
    list.push(palChoice('palGuard', '另派人护送候讯', '先到沿途收管待逮者，分别解京。案未审明，一概不得刑讯。'))
  }
  return list
}

export function palaceExtra(s, id) {
  const action = palaceActions(s).find(item => item.id === id)
  if (!action) return '此差眼下无须再办。'
  if (action.disabled) return action.disabled
  const c = s.court
  switch (id) {
    case 'palRush':
      c.rush = true
      return '军务已到案首。下次新批约' + palDays(c) + '日拟成，原先发出的解票不追改。'
    case 'palDeskHand':
      c.handover = palNextHand(s)
      return '两房在交单上各押一字。阁中交清' + c.handover + '项，新案约' + palDays(c) + '日拟成。'
    case 'palCheck':
      c.separate = true
      s.money.treasury -= 1
      return '科臣另取军前副册的差费已付一万两。此后库票与领单有两路可查。'
    case 'palSeek':
      c.witness = '在署'
      return '认得卷号的书手回到值房，只肯说册子还在。若要他亲自指卷，须许照抄者免责。'
    case 'palPledge':
      palPromise(c)
      return '书手交出原底，改名处的笔迹仍待查。免坐只及照抄，不及篡改。'
    case 'palRecall':
      c.factory = '内官署理'
      c.wei = c.wei === '只督东厂' ? '停差' : '只留秉笔'
      return '魏交出东厂印，' + (c.wei === '停差' ? '已无宫中差事。' : '还能经手章奏。') + '旧册与门生没有随印一起交出。'
    case 'palPetition':
      c.secretary = '内监署理'
      if (c.witness === '散去') return '王体乾不再阅疏。收发簿里有旧卷号，值房的人散了，得先访回书手。'
      c.register = '原底'
      return '署印内官将疏中卷号同收发簿一比，查到了军功原底。书手是否肯认笔迹，还看有没有保结。'
    case 'palReopen':
      c.factory = '内官署理'
      return '厂库重开。署厂内官可以发令，仍须自己找回旧日门路。'
    case 'palGuard':
      c.guards = true
      return '沿途另有专人收管，回报待季末送到。'
  }
}

export function palaceReport(s) {
  const c = s.court
  const fx = palaceEffects(s)
  const [share, reach] = palAgency(c)
  const remaining = palHandover.slice(c.handover)
  const authority = '宫中皇命 ' + c.seal + ' × 授权 ' + Math.round(share * 100) + '% × 经手渠道 ' + Math.round(reach * 100) + '%。'
  const handover = remaining.length ? '还欠' + remaining.join('、') + '。' : '四项已交。'
  const proof = fx.check ? '可取军前另册复核。' : '只有本署抄件，可另请科臣取证。'
  const person = c.wei === '已故' ? '旧人仍可互通消息，不能借死者名义发令。' :
    c.factory === '魏忠贤' ? '有事求厂，厂里也先知道问的是谁。' : '魏不能发厂令，门生还可替他说情。'
  return [
    { title: '内阁 · ' + fx.chief, text: handover + '新票约' + fx.days + '日。' +
      (c.rush ? '军务居首，旧件顺延。' : c.backlog ? '上季插办留下四工日。' : '前有八工日旧件。') +
      (c.work ? '本季另有' + c.work + '工日交割或覆核。' : '') +
      (c.oldBond ? '黄立极保留旧稿答辩。' : '') },
    { title: '司礼掌印 · ' + c.secretary, text: '魏忠贤' + c.wei + '。崔呈秀' + c.cui + '。' +
      (c.cui === '兼掌两署' ? '兵部交册、都察院覆核，末了都归崔。' : '兵部与都察院分署。') },
    { title: '东厂 · ' + c.factory + ' · 公权 ' + fx.power, text: authority +
      '魏系尚能联络' + c.circle + '人。' + person },
    { title: '护驾与交册', text: '近侍奉符守门。军功册' + c.register + '，书手' + c.witness + '。' +
      (c.pledged ? '照抄免坐，改笔另审。' : '未有免坐保结。') + proof },
    { title: '阁部会同 · ' + ['各自为政', '部分会同', '有人联保'][fx.support], text:
      (c.joint || '先核旧署名') + '。' + (c.finding || (palProof(c)
        ? '原底与军前另册俱在，可核功次。追究主使另须凭据。'
        : '要改回功次，须取原底和独立副册。')) },
  ]
}
