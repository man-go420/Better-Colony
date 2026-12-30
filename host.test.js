'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { parseGuests, tunnelArgs, protectedURL, isAccessRedirect, makeHosting, verifyGate } = require('./host')
const { server, createGuestServer, configureHosting } = require('./server')
const { renderCaptain, encodePortrait } = require('./captain')

test('only explicit addresses can start a protected tunnel', () => {
  const guests = parseGuests('friend@example.com, FRIEND@example.com\nother+guest@example.org')
  assert.deepEqual(guests,['friend@example.com','other+guest@example.org'])
  for (const value of ['', '*,', '*@example.org','--url', 'guest@.', 'name <user@example.org>', 'guest@example.org\n--protocol']) {
    assert.throws(() => parseGuests(value))
  }
  assert.throws(() => tunnelArgs('http://127.0.0.1:3030',[]))
  assert.deepEqual(tunnelArgs('http://127.0.0.1:3030',guests).slice(-4),
    ['--allowed-mail',guests[0],'--allowed-mail',guests[1]])
})

test('a printed URL alone or an unprotected page is never ready', () => {
  const url = 'https://example-test.trycloudflare.com'
  const output = 'Your protected quick Tunnel has been created!\n| '+url+' |\nAuthentication: One-Time PIN'
  assert.equal(protectedURL(output),undefined)
  assert.equal(protectedURL(url+'\nRegistered tunnel connection'),undefined)
  assert.equal(protectedURL(output+'\nRegistered tunnel connection'),url)
  for (const location of ['https://example.org','https://x.cloudflareaccess.com.evil.test/cdn-cgi/access/login/site','http://x.cloudflareaccess.com/cdn-cgi/access/login/site']) {
    assert.equal(isAccessRedirect(new Response(null,{status:302,headers:{location}})),false)
  }
  assert.equal(isAccessRedirect(new Response('Better Colony')),false)
  for (const [location,expected] of [
    ['https://login.trycloudflare.com/authorize?state=test',true],
    ['https://unrelated.trycloudflare.com/authorize',false],
    ['https://login.trycloudflare.com/authorize-other',false],
    ['https://login.trycloudflare.com.example.org/authorize',false],
    ['http://login.trycloudflare.com/authorize',false]
  ]) assert.equal(isAccessRedirect(new Response(null,{status:302,headers:{location}})),expected)
  assert.equal(isAccessRedirect(new Response(null,{status:302,headers:{
    location:'https://team.cloudflareaccess.com/cdn-cgi/access/login/site'
  }})),true)
})

test('slow DNS keeps the same tunnel, and an open page fails the sign-in check', async t => {
  const url='https://test-gate.trycloudflare.com'
  let pending=56, checks=0, elapsed=0, protectedPage=true
  const pause=async ms=>{ elapsed+=ms }
  const signal=new AbortController().signal
  t.mock.method(global,'fetch',async (target,options)=>{
    if (target.startsWith('https://cloudflare-dns.com/dns-query?')) {
      assert.equal(new URL(target).searchParams.get('name'),new URL(url).hostname)
      return Response.json({Status:pending-->0?3:0})
    }
    assert.equal(target,url)
    assert.equal(options.redirect,'manual')
    checks++
    if (!protectedPage) return new Response('Better Colony')
    return new Response(null,{status:302,headers:{
      location:'https://team.cloudflareaccess.com/cdn-cgi/access/login/site'
    }})
  })
  await verifyGate(url,signal,pause)
  assert.equal(checks,1)
  assert(elapsed>=14*60000)
  protectedPage=false
  await assert.rejects(verifyGate(url,signal,pause), /could not be verified/)
})

async function listen(s,t) {
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  t.after(()=>{ s.closeAllConnections(); s.close() })
  return 'http://127.0.0.1:'+s.address().port
}
async function post(base,data,expected=200,endpoint='/game') {
  const r=await fetch(base+endpoint,{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify(data)})
  assert.equal(r.status,expected,endpoint+' '+(data.op||data.action))
  return r.headers.get('content-type')?.includes('json') ? r.json() : r.text()
}

test('the host can prepare a private table while DNS is pending, guests must wait and use the passcode',async t=>{
  const local=await listen(server,t), guest=await listen(createGuestServer(),t)
  const hostKey='private-test-key', password='private-test-passcode', portrait=encodePortrait(renderCaptain({}))
  t.after(()=>configureHosting(null))
  let publish,disconnect
  const config=makeHosting(local,guest,hostKey,async (origin,emails,closed)=>{
    assert.equal(origin,guest)
    assert.deepEqual(emails,['friend@example.com'])
    disconnect=closed
    return new Promise(resolve=>{publish=resolve})
  })
  configureHosting(config)
  const setup=(data,status)=>post(local,{hostKey,...data},status,'/setup')
  const create={op:'create',hostKey,name:'Captain',portrait,password}
  const join={op:'join',name:'Guest',portrait,password}
  assert.equal((await fetch(local+'/setup')).status,200)
  assert.equal((await fetch(guest+'/')).status,403)
  await setup({action:'read',hostKey:'invalid'},400)
  await setup({action:'start',addresses:'*@example.com'},400)
  await post(local,create,400)
  await setup({action:'start',addresses:'friend@example.com'})
  assert.equal((await setup({action:'status'})).url,null)
  await setup({action:'start',addresses:'other@example.com'},400)
  await post(local,{...create,isPublic:true},400)
  await post(local,{...create,password:''},400)
  const host=await post(local,create)
  assert.equal(host.hasPassword,true)
  assert.equal(host.isPublic,false)
  assert.equal(JSON.stringify(host).includes(password),false)
  const room=host.room
  join.room=room
  const manage=(op,more={},status)=>post(local,{op,key:host.key,room,...more},status)
  await manage('settings',{password:''},400)
  await manage('settings',{isPublic:true},400)
  await post(local,join,400)
  await post(guest,join,403)
  publish({url:guest})
  assert.equal((await setup({action:'status'})).url,guest)
  assert.equal((await fetch(guest+'/setup')).status,400)
  await post(guest,{action:'read',hostKey},400,'/setup')
  assert.equal((await fetch(guest+'/join/'+room,{headers:{origin:'https://example.org'}})).status,403)
  const html=await (await fetch(guest+'/join/'+room)).text()
  assert.match(html,/data-hosting="guest"/)
  assert(!html.includes(hostKey)&&!html.includes(password)&&!html.includes('friend@example.com'))
  assert.deepEqual(await (await fetch(guest+'/lobbies')).json(),{lobbies:[]})
  await post(guest,create,400)
  await post(guest,{...join,room:host.code},400)
  await post(guest,{...join,password:'wrong'},400)
  await post(guest,{room,key:host.key,op:'sync'},400)
  await post(guest,{room,key:host.key},400,'/live')
  const friend=await post(guest,join)
  assert.equal(friend.i,1)
  assert(!JSON.stringify(friend).includes(host.key))
  const act=(op,more={},status)=>post(guest,{room,key:friend.key,op,...more},status)
  await act('addBot',{},400)
  await act('chat',{message:'Ready'})
  assert.equal((await manage('sync')).chat.at(-1).text,'Ready')
  const lobby=await manage('addBot')
  const started=await manage('start',{version:lobby.version})
  assert.equal(started.started,true)
  assert.equal((await act('sync')).players.length,3)
  await manage('leave')
  const another=await post(local,create)
  const bad={...join,room:another.room,password:'oops'}
  for(let i=0;i<5;i++)assert.match((await post(guest,bad,400)).error,/Incorrect/)
  assert.match((await post(guest,bad,400)).error,/Too many/)
  disconnect()
  assert.equal((await fetch(guest+'/')).status,403)
  assert.equal((await setup({action:'status'})).url,null)
  await post(local,{room:another.room,key:another.key,op:'leave'})
})
