const fs=require('fs'),assert=require('assert'),crypto=require('crypto')
process.env.DOMAIN='192.0.2.10'
const room=crypto.randomBytes(16).toString('hex'), key=crypto.randomBytes(24).toString('hex')
const mockFS={...fs,mkdirSync(){},existsSync:()=>true,readFileSync:(p,...args)=>p==='data/settings.json'?JSON.stringify({room,key}):fs.readFileSync(p,...args)}
let handler
require('http').createServer=f=>{handler=f;return {listen(){}}}
const s=fs.readFileSync('fir.js','utf8').replace("'data/fir.db'","':memory:'")
const makeTestQR=new Function('require',s+'\nreturn makeQR')(id=>id==='fs'?mockFS:require(id))
for(const file of ['fir.html','fir-demo.html'])new Function(fs.readFileSync(file,'utf8').split('<script>')[1].split('</script>')[0])
async function request(method,path,cookie='',b=null,token=''){
let q=require('stream').Readable.from(b?[b]:[]);Object.assign(q,{method,url:'/'+room+'/'+path,headers:{cookie,'content-type':'image/jpeg',authorization:'Bearer '+token}});let code,body,h={};await handler(q,{setHeader(k,v){h[k]=v},writeHead(c){code=c},end(x){body=x}});return {code,body,h}}
;(async()=>{
let list=JSON.parse((await request('GET','test50/list')).body)
assert.equal(list.length,50)
assert.equal((await request('POST','test50/add')).code,405)
assert.equal((await request('GET','list')).body,'[]')
let frames=await Promise.all(list.map(async id=>(await request('GET','test50/'+id)).body))
const cookies=await Promise.all(list.map(async()=> (await request('GET','list')).h['Set-Cookie'].split(';')[0]))
const start=Date.now()
let replies=await Promise.all(frames.map((b,i)=>request('POST','add',cookies[i],b)))
assert(replies.every(x=>x.code===200))
assert.equal(new Set(replies.map(r=>r.body)).size,50)
assert.equal((await request('POST','add',cookies[0],frames[1])).code,409)
assert.equal(JSON.parse((await request('GET','list')).body).length,50)
console.log('50 OK',Date.now()-start,process.memoryUsage().rss/1048576)
assert.equal((await request('GET','qr')).body,makeTestQR('https://192.0.2.10/'+room+'/'))
const more=await Promise.all(frames.map(async b=>request('POST','add',(await request('GET','list')).h['Set-Cookie'].split(';')[0],b)))
assert(more.every(r=>r.code===200))
assert.equal((await request('POST','add',(await request('GET','list')).h['Set-Cookie'].split(';')[0],frames[0])).code,409)
assert.equal((await request('DELETE',replies[0].body,'',null,'wrong')).code,404)
assert.equal((await request('DELETE',replies[0].body,'',null,key)).code,200)
assert.deepEqual(JSON.parse((await request('GET','list')).body).sort(),replies.slice(1).concat(more).map(r=>r.body).sort())
console.log('Capacity and moderation OK')
const h=fs.readFileSync('fir.html','utf8'),layout=new Function(h.slice(h.indexOf('function layout'),h.indexOf('function draw'))+';return layout')()
for(let n=1;n<=100;n++){let a=layout(n);assert.equal(a.length,n);for(let [x,y,r] of a)for(let [u,v] of a)if(u!==x||v!==y)assert(Math.hypot(u-x,v-y)>2*r)}
console.log(layout(50)[0],layout(50).map(a=>a[1]).sort((a,b)=>a-b).slice(0,6))
})()
