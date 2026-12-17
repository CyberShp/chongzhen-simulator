// Original, symbolic woodcut portraits. Robe colours distinguish appointments.
export function portrait(key){
  const [coat,hat,age,beard,skin]=({
    lu:['#315b66',0,0,1,'#dbac7c'], cao:['#77402b',1,0,0,'#d09b70'],
    yuan:['#884134',0,0,2,'#cf976c'], sun:['#49565a',0,1,2,'#e0b384'],
    bi:['#604446',0,1,1,'#dca57b'],xu:['#394e52',2,1,2,'#e1ac7b'],
    inner:['#7e3029',3,1,0,'#dab184'], book:['#35605a',0,0,1,'#e0b182'],
    border:['#42585a',1,0,1,'#cf986d'], old:['#86402f',0,1,2,'#deac7d']
  })[key]||['#3e5959',0,1,1,'#d2a579']
  const ink='#242623',hair=age?'#c5c0ae':ink
  return `<svg class="portrait" viewBox="0 0 100 104" aria-hidden="true" fill="none" stroke="#37291d" stroke-linejoin="round">
    <path fill="${coat}" d="M1 109Q4 88 13 86L39 74H61L87 86Q96 90 99 109"/>
    <path fill="#e4d2ac" d="M31 79L37 70L63 70L69 79L51 104Z"/>
    <path fill="${skin}" d="M39 63H61V80L51 89L39 80Z"/>
    <path fill="${skin}" d="M28 48Q21 40 23 52L27 60L31 61L36 72L46 79L56 79L67 70L71 59L74 57L77 46Q77 41 71 46L70 26L30 27Z"/>
    <path fill="#ac6540" stroke="none" opacity=".4" d="M28 39L33 61L43 74L56 78L45 78L34 70L30 60ZM53 47L57 60L51 60L49 57Z"/>
    <path fill="${hair}" d="M28 35L31 51L35 35L64 33L70 51L73 32Z"/>
    <path stroke="${hair}" stroke-width="${age?2.2:3}" d="M34 45Q40 ${key==='cao'?45:41} 46 47 M54 47Q62 ${key==='cao'?45:41} 67 45"/>
    <path stroke-width="1.4" d="M35 50L41 49L46 50 M55 50L60 49L65 50 M49 50L47 59L52 60 M44 68Q51 66 57 68"/>
    <path fill="${ink}" d="M39 49h4q-1 5-4 0M58 49h4q-1 5-4 0"/>
    ${age?'<path stroke="#995e42" d="M36 54L44 53 M55 53L65 54 M43 60L38 67 M58 60L63 67 M41 39L58 39"/>':''}
    ${beard?`<path fill="${hair}" stroke-width=".6" d="M49 62Q40 61 35 72L46 65L51 63L64 71Q60 61 51 62 M40 71Q49 76 60 71Q60 81 50 ${beard===1?87:100}L46 83L43 86Z"/>`:''}
    ${hat===0?`<path fill="${ink}" d="M30 29L29 15Q33 5 50 6Q68 5 71 15L70 28L91 23Q99 25 96 31L72 35L28 36L5 31Q1 25 8 23Z"/><path stroke="#7b745c" d="M30 29Q50 25 70 29M40 10L39 26"/>`:
      hat===1?`<path fill="#953929" d="M49 12Q45 0 31 3Q42 4 41 14L37 17Q53 14 51 8Z"/><path fill="#494b45" d="M44 13H56L58 18Q73 19 76 39L82 63L70 74L70 37H29L29 74L18 63L24 39Q25 23 43 18Z"/><path fill="#be9651" d="M24 32H46L48 15H53L55 32H77L79 38H22Z"/><path d="M56 19Q65 21 68 31M45 18Q37 20 34 31"/>`:
      `<path fill="${ink}" d="M28 36L24 18L31 9L40 ${hat===2?12:6}L58 6L68 11L74 17L72 36Z"/><path stroke="#a2874e" d="M27 29Q50 24 72 29 M32 16L35 24M64 24L68 16"/>`}
    <path stroke="#c9aa67" d="M12 87L36 104M87 86L62 104M29 81L42 101M71 81L57 104"/>
  </svg>`
}

export function sigil(text='御览'){
  return '<span class="sigil" aria-hidden="true">'+text+'</span>'
}
export function symbol(key){
  const path={
    talent:'M12 17C8 16 5 16 2 18V5C6 3 8 3 12 5C16 3 18 3 22 5V18Q17 15 12 17V5M5 9L9 8M15 8L19 9',
    court:'M2 9L12 3L22 9ZM4 11H20M6 12V18M10 12V18M14 12V18M18 12V18M3 19H21M2 22H22',
    finance:'M3 7Q6 4 9 8Q12 3 15 8Q18 4 21 7L18 16Q12 20 6 16ZM4 8Q12 15 20 8M7 20H17',
    defense:'M5 22V2M5 4Q10 1 15 5Q19 7 22 4L20 15Q15 17 12 14Q8 12 5 14',
    archive:'M6 5H19V21H6ZM5 2H16M2 8H8M2 13H8M2 18H8M11 9H16M11 13H16',
    save:'M3 4H18L21 7V21H3ZM8 4V11H16V4M7 21V15H17V21',
    undo:'M3 11L9 5M3 11L9 17M4 11H15Q22 11 21 18',
    sound:'M5 10V14H9L15 20V4L9 10ZM18 8Q22 12 18 16',
    compare:'M3 21V8H8V21ZM10 21V3H15V21ZM17 21V12H22V21Z'
  }[key]
  return '<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>'
}
