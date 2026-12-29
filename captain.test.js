const test=require('node:test'),assert=require('node:assert/strict')
const {renderCaptain,encodePortrait,normalize,choices,defaults}=require('./captain')
test('captains are opaque 64x64 pixel portraits compatible with the RGB upload format',()=>{
 const pixels=renderCaptain(defaults)
 assert.equal(pixels.length,64*64*4)
 for(let i=3;i<pixels.length;i+=4)assert.equal(pixels[i],255)
 const encoded=encodePortrait(pixels)
 assert.equal(encoded.length,16384);assert.equal(Buffer.from(encoded,'base64').length,12288)
 // Adjacent pairs of pixels are the same: the art remains a crisp 32x32 grid.
 for(let y=0;y<64;y+=2)for(let x=0;x<64;x+=2){const i=(y*64+x)*4;assert.deepEqual(pixels.slice(i,i+4),pixels.slice(i+4,i+8));assert.deepEqual(pixels.slice(i,i+4),pixels.slice(i+256,i+260))}
})
test('all character choices produce distinct portraits and preserve valid pixel data',()=>{
 for(const [key,values] of Object.entries(choices)){
  const portraits=values.map(([value])=>encodePortrait(renderCaptain({...defaults,[key]:value})))
  assert.equal(new Set(portraits).size,values.length,key+' choices should visibly differ')
 }
})
test('invalid options fall back to safe defaults and rendering is deterministic',()=>{
 assert.deepEqual(normalize({gender:'bad',shirt:'<script>',hairstyle:null}),defaults)
 assert.deepEqual(renderCaptain({}),renderCaptain(defaults))
 assert.deepEqual(normalize({gender:'female'}),{...defaults,gender:'female'})
})
