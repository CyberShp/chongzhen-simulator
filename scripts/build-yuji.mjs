// Produce a single, network-independent file. The same native ESM sources
// run directly in public/yuji in Vite development and production.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const repo=fileURLToPath(new URL('../', import.meta.url))
const target=resolve(process.argv[2]||resolve(repo,'dist/yuji-offline.html'))
const read=(file,encoding='utf8')=>readFileSync(resolve(repo,'public/yuji',file),encoding)
const modules=new Map()
function pack(name){
  if(modules.has(name))return
  const exports=[]
  const code=read(name)
    .replace(/^import \{([^}]+)\} from '\.\/([\w-]+\.mjs)'[;]?$/gm,(_,bindings,src)=>{
      pack(src)
      return 'const {'+bindings+'} = modules['+JSON.stringify(src)+'];'
    })
    .replace(/^export ((?:async )?function|const) (\w+)/gm,(_,type,member)=>{
      exports.push(member)
      return type+' '+member
    })
  if(/^(export|import) /m.test(code))throw Error('Unsupported module syntax in '+name)
  modules.set(name,'modules['+JSON.stringify(name)+']=(()=>{\n'+code+'\nreturn {'+exports.join(',')+'}\n})();')
}
pack('app.mjs')
const script="(()=>{'use strict';const modules={};\n"+Array.from(modules.values()).join('\n')+'\n})();'
const page=read('index.html')
  .replace(/<link rel="stylesheet" href="\.\/([\w-]+\.css)">/g,(_,name)=>'<style>'+
    read(name).replaceAll('./title-bg.jpg','data:image/jpeg;base64,'+read('title-bg.jpg','base64'))+'</style>')
  .replace('<script type="module" src="./app.mjs"></script>',()=>'<script>'+script.replace(/<\/script/gi,'<\\/script')+'</script>')
if(!page.includes('data:image/jpeg;base64,') || !page.includes(script.slice(0,50))) throw Error('Missing inline resources')
mkdirSync(dirname(target),{recursive:true})
writeFileSync(target,page)
console.log(target,modules.size,'modules',Buffer.byteLength(page),'bytes')
