'use strict'
const { spawn } = require('node:child_process')
const { randomBytes, createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { setTimeout: delay } = require('node:timers/promises')
const { server, createGuestServer, configureHosting } = require('./server')

const addressFile = path.join(process.env.LOCALAPPDATA || os.homedir(), 'Better Colony', 'guests.txt')
function parseGuests(text) {
  if (typeof text !== 'string' || text.length > 5000) throw Error('Enter the guest email addresses.')
  const addresses = [...new Set(text.toLowerCase().split(/[,;\s]+/).filter(Boolean))]
  if (!addresses.length || addresses.length > 20) throw Error('Enter 1 to 20 individual guest addresses.')
  for (const address of addresses) {
    const [user, domain, extra] = address.split('@')
    if (extra !== undefined || !domain || !domain.includes('.') || address.length > 254 ||
        user.length > 64 || !/^[a-z0-9][a-z0-9._%+-]*$/.test(user) || user.endsWith('.') ||
        user.includes('..') || !domain.split('.').every(s => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(s))) {
      throw Error('Check the addresses. Use individual emails only, with no wildcards or display names.')
    }
  }
  return addresses
}

async function get(url) {
  const r = await fetch(url, {signal: AbortSignal.timeout(90000)})
  if (!r.ok) throw Error('Cloudflare download failed (HTTP ' + r.status + ').')
  return r
}
async function tunnelTool() {
  const name = 'cloudflared-windows-' + (process.arch === 'arm64' ? 'arm64' : 'amd64') + '.exe'
  const file = path.join(__dirname, name)
  const info = await (await get('https://api.github.com/repos/cloudflare/cloudflared/releases/latest')).json()
  const asset = info.assets.find(a => a.name === name)
  if (!asset?.digest?.startsWith('sha256:')) throw Error('No verified Cloudflare release found.')
  const valid = data => 'sha256:' + createHash('sha256').update(data).digest('hex') === asset.digest
  if (fs.existsSync(file) && valid(fs.readFileSync(file))) return file
  const data = Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer())
  if (!valid(data)) throw Error('Cloudflare download checksum mismatch.')
  fs.writeFileSync(file, data)
  return file
}

function tunnelArgs(local, guests) {
  return ['tunnel','--no-autoupdate','--protocol','http2','--url',local,
    ...parseGuests(guests.join(',')).flatMap(email => ['--allowed-mail',email])]
}
function protectedURL(logs) {
  if (!/protected quick tunnel has been created/i.test(logs) ||
      !/Authentication:\s+One-Time PIN/i.test(logs) || !logs.includes('Registered tunnel connection')) return
  return logs.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|$)/)?.[0]
}
function isAccessRedirect(response) {
  if (![301,302,303,307,308].includes(response.status)) return false
  try {
    const url = new URL(response.headers.get('location'))
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return false
    // Quick Tunnels use the shared Cloudflare login rather than a team login.
    return (url.hostname === 'login.trycloudflare.com' && url.pathname === '/authorize') ||
      (url.hostname.endsWith('.cloudflareaccess.com') && url.pathname.startsWith('/cdn-cgi/access/login/'))
  } catch { return false }
}
async function namePublished(url, signal) {
  // Avoid priming the PC's DNS cache with a negative result during provisioning.
  const hostname = new URL(url).hostname
  try {
    const r = await fetch('https://cloudflare-dns.com/dns-query?name='+hostname+'&type=A',{
      headers:{accept:'application/dns-json'},signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])})
    if (r.ok && (await r.json()).Status === 3) return false
  } catch { /* If the DNS API is unavailable, use the normal HTTPS check. */ }
  return true
}

async function verifyGate(url, signal, pause=delay) {
  // Probe as an anonymous visitor. The app itself must never be returned here.
  const end = Date.now() + 30*60000
  let reason = 'The Cloudflare sign-in page did not respond.'
  await pause(5000, null, {signal})
  while (Date.now() < end) {
    if (!await namePublished(url,signal)) {
      reason = 'Cloudflare has not published the temporary address in DNS.'
      await pause(15000,null,{signal})
      continue
    }
    let response
    try {
      response = await fetch(url, {redirect:'manual', headers:{accept:'text/html'},
        signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])})
    } catch (err) {
      if (err.cause?.code === 'ENOTFOUND') reason = 'Cloudflare has not published the temporary address in DNS.'
    }
    if (response) {
      await response.body?.cancel()
      if (isAccessRedirect(response)) return
      if (response.status < 500 && response.status !== 429) {
        throw Error('Cloudflare email protection could not be verified (HTTP ' + response.status + ').')
      }
    }
    await pause(4000, null, {signal})
  }
  throw Error(reason + ' The tunnel was closed. Try again later.')
}
async function startTunnel(local, guests, onClose) {
  const args = tunnelArgs(local, guests)
  const file = await tunnelTool()
  // Never pass the game host key to another process.
  const child = spawn(file, args, {windowsHide:true, stdio:['ignore','pipe','pipe']})
  const stop = () => child.kill()
  process.once('exit', stop)
  const controller = new AbortController()
  let active = false
  const stopped = new Promise((_,reject) => {
    child.once('error', () => reject(Error('Could not run cloudflared.')))
    child.once('close', () => {
      process.off('exit', stop)
      controller.abort()
      if (active) onClose()
      reject(Error('Cloudflare stopped. Check your connection and the email list.'))
    })
  })
  const ready = new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(Error('No protected tunnel registered.')), 50000)
    timer.unref()
    let logs = ''
    function read(data) {
      logs = (logs + data).slice(-32768)
      const url = protectedURL(logs)
      if (!url) return
      clearTimeout(timer)
      child.stdout.off('data',read)
      child.stderr.off('data',read)
      resolve(url)
    }
    child.stdout.on('data',read)
    child.stderr.on('data',read)
  })
  try {
    const url = await Promise.race([ready,stopped])
    console.log('Cloudflare registered the tunnel. Checking public DNS and email protection...')
    await Promise.race([verifyGate(url,controller.signal),stopped])
    active = true
    return {url,stop}
  } catch (err) {
    stop()
    throw err
  }
}

async function listen(s) {
  await new Promise((resolve,reject) => {
    s.once('error',reject)
    s.listen(0,'127.0.0.1',resolve)
  })
  return 'http://127.0.0.1:' + s.address().port
}
function makeHosting(local,remote,secret,launch=startTunnel,file=addressFile) {
  let guests, error, startedAt
  const config = {secret,local,publicURL:null,setup,get configured() { return !!guests }}
  function status() {
    return {startedAt, error, url:config.publicURL}
  }
  function launchNow() {
    startedAt = Date.now()
    error = null
    launch(remote,guests,() => {
      config.publicURL = null
      error = 'The tunnel closed. Reconnect, then share the new invite.'
      console.error(error)
    }).then(tunnel => {
      config.publicURL = tunnel.url
      console.log('Cloudflare sign-in confirmed. Keep this window open. Ctrl+C stops hosting.')
    }).catch(err => {
      error = err.message === 'fetch failed' ? 'Could not reach GitHub or Cloudflare. Check your connection.' : err.message
      console.error(error)
    })
  }
  function setup(data) {
    if (data.action === 'status') return status()
    if (data.action === 'read') {
      if (guests) return {configured:true}
      return {addresses:fs.existsSync(file) ? fs.readFileSync(file,'utf8') : ''}
    }
    if (data.action === 'retry' && guests && error && !config.publicURL) {
      launchNow()
      return status()
    }
    if (data.action !== 'start' || guests) throw Error('Restart Host.cmd before changing the guest list.')
    const parsed = parseGuests(data.addresses)
    if (data.save) {
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,parsed.join('\n')+'\n',{mode:0o600})
    } else if (data.save === false && fs.existsSync(file)) {
      fs.writeFileSync(file,'')
    }
    guests = parsed
    launchNow()
    return status()
  }
  return config
}

async function run() {
  const secret = randomBytes(32).toString('hex')
  const local = await listen(server)
  const remote = await listen(createGuestServer())
  const config = makeHosting(local,remote,secret)
  configureHosting(config)
  const link = local + '/setup#' + secret
  console.log('Open this private setup page on this PC only. Do not share it.\n' + link)
  spawn('rundll32.exe',['url.dll,FileProtocolHandler',link],{windowsHide:true}).on('error',()=>console.log('Open the setup address manually.'))
}
if (require.main === module) run().catch(e => { console.error(e.message); process.exit(1) })
module.exports = {makeHosting,parseGuests,tunnelArgs,protectedURL,isAccessRedirect,verifyGate,startTunnel}
