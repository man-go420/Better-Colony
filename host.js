const {spawn}=require('node:child_process')
const {randomBytes,createHash}=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const {server}=require('./server')
const secret=process.env.TABLE_HOST=randomBytes(32).toString('hex')
async function get(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(120000)})
 if(!r.ok)throw Error('Download failed '+r.status)
 return r
}
async function tunnelTool(){
 const name='cloudflared-windows-'+(process.arch==='arm64'?'arm64':'amd64')+'.exe'
 const file=path.join(__dirname,name)
 console.log('Checking the official Cloudflare release and SHA-256 checksum...')
 const info=await (await get('https://api.github.com/repos/cloudflare/cloudflared/releases/latest')).json()
 const asset=info.assets.find(a=>a.name===name)
 if(!asset?.digest?.startsWith('sha256:'))throw Error('No verified release found')
 const valid=data=>'sha256:'+createHash('sha256').update(data).digest('hex')===asset.digest
 if(fs.existsSync(file)&&valid(fs.readFileSync(file)))return file
 console.log('Downloading the verified portable tunnel program into the game folder...')
 const data=Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer())
 if(!valid(data))throw Error('Download checksum mismatch')
 fs.writeFileSync(file,data)
 return file
}
async function ready(url){
 for(let i=0;i<25;i++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(4000)})
   if(r.ok){
    const html=await r.text()
    if(html.includes('<title>Better Colony')||html.includes('<title>Tidebound'))return
   }
  }catch{}
  await new Promise(done=>setTimeout(done,1500))
 }
 throw Error('Cannot reach the game through the tunnel. Check internet access and relaunch.')
}
async function run(){
 const file=await tunnelTool()
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const local='http://127.0.0.1:'+server.address().port
 await ready(local)
 console.log('Opening temporary Cloudflare tunnel...')
 const child=spawn(file,['tunnel','--no-autoupdate','--protocol','http2','--url',local],{windowsHide:true})
 process.on('exit',()=>child.kill())
 child.on('error',fail)
 child.on('exit',()=>fail(Error('Tunnel closed. Relaunch Host.cmd for a new game.')))
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Tunnel startup timed out')),60000)
  let logs=''
  function read(data){
   logs=(logs+data).slice(-6000)
   const m=logs.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)
   if(m){clearTimeout(timer);resolve(m[0])}
  }
  child.stdout.on('data',read)
  child.stderr.on('data',read)
 })
 await ready(url)
 const link=url+'/#host='+secret
 console.log('HOST ONLY - do not share this address.\n'+link+'\nCreate a table, then click Copy invite. Keep this window open and your PC awake. Ctrl+C stops hosting.')
 spawn('rundll32.exe',['url.dll,FileProtocolHandler',link],{windowsHide:true}).on('error',()=>console.log('Open the host address manually.'))
}
function fail(e){console.error(e.message,e.cause?.message||'');process.exit(1)}
run().catch(fail)