const test=require('node:test'),assert=require('node:assert/strict'),{createBoard}=require('./catan-board')
test('standard board has shared intersections, edges, terrain and numbered land',()=>{
 for(let i=0;i<100;i++){
 const b=createBoard();assert.equal(b.tiles.length,19);assert.equal(b.vertices.length,54);assert.equal(b.edges.length,72)
 const counts={};for(const t of b.tiles){counts[t.resource]=(counts[t.resource]||0)+1;assert.equal(t.vertices.length,6);assert.equal(t.edges.length,6);if(t.resource==='barren')assert.equal(t.number,null);else assert.ok(t.number>=2&&t.number<=12&&t.number!==7)}
 assert.deepEqual(counts,{...counts,timber:4,fiber:4,grain:4,brick:3,ore:3,barren:1})
 assert.deepEqual(b.tiles.filter(t=>t.number).map(t=>t.number).sort((a,b)=>a-b),[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12])
 for(const e of b.edges){assert.ok(e.tiles.length===1||e.tiles.length===2);for(const v of e.vertices)assert.ok(b.vertices[v].edges.includes(e.id))}
 }
})
